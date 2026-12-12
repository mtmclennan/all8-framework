import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { readConfig } from "../../src/lib/deploy/runtime";
import { checkImageLimits, inspectImage, stripMetadata } from "../../worker/src/images";
import type { FileScanner } from "../../worker/src/scanner";
import { acceptUpload, quarantineKey, readyKey, scanQuarantined, uploadStates, type UploadDeps } from "../../worker/src/uploads";
import { baseEnv, productionEnv } from "./helpers";

/** Minimal in-memory R2 bucket for tests. */
function memBucket() {
  const m = new Map<string, { bytes: Uint8Array; httpMetadata?: R2HTTPMetadata; customMetadata?: Record<string, string>; uploaded: Date }>();
  const obj = (key: string) => {
    const v = m.get(key);
    return v ? { key, ...v, size: v.bytes.length, arrayBuffer: async () => v.bytes.slice().buffer, body: new Response(v.bytes).body } : null;
  };
  const bucket = {
    async put(key: string, value: Uint8Array | ArrayBuffer | ReadableStream, opts: R2PutOptions = {}) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value instanceof ArrayBuffer ? value : await new Response(value).arrayBuffer());
      m.set(key, { bytes, httpMetadata: opts.httpMetadata as R2HTTPMetadata, customMetadata: opts.customMetadata, uploaded: new Date() });
    },
    async get(key: string) {
      return obj(key);
    },
    async head(key: string) {
      return obj(key);
    },
    async delete(key: string) {
      m.delete(key);
    },
    async list({ prefix = "", limit = 1000 }: R2ListOptions = {}) {
      return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((k) => ({ key: k, uploaded: m.get(k)!.uploaded })) };
    },
  };
  return { bucket: bucket as unknown as R2Bucket, m };
}

const jpegWithExif = async (w = 64, h = 48) => {
  const img = await sharp({ create: { width: w, height: h, channels: 3, background: "#336699" } }).jpeg().withMetadata({ exif: { IFD0: { Copyright: "SECRET-OWNER", Artist: "GPS-HOME-ADDRESS" } } }).toBuffer();
  return new Uint8Array(img);
};
const png = async (w: number, h: number) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: "#000" } }).png().toBuffer());
const webp = async (w: number, h: number) => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: "#000" } }).webp().toBuffer());
const form = (sid: string, bytes: Uint8Array, name = "x.bin") => {
  const f = new FormData();
  f.set("submissionId", sid);
  f.set("file", new File([bytes], name));
  return f;
};
const limits = { maxFiles: 3, maxBytes: 5 * 1048576, maxPixels: 40_000_000, maxDimension: 8000 };
const deps = (over: Partial<UploadDeps> = {}): UploadDeps => ({ bucket: memBucket().bucket, mode: "images", limits, production: false, defer: () => {}, ...over });
const has = (bytes: Uint8Array, s: string) => Buffer.from(bytes).includes(Buffer.from(s));

describe("image inspection", () => {
  it("reads dimensions from JPEG, PNG and WebP headers without decoding", async () => {
    expect(inspectImage(await jpegWithExif(64, 48))).toEqual({ type: "image/jpeg", width: 64, height: 48 });
    expect(inspectImage(await png(30, 20))).toEqual({ type: "image/png", width: 30, height: 20 });
    expect(inspectImage(await webp(40, 10))).toMatchObject({ type: "image/webp", width: 40, height: 10 });
  });
  it("rejects malformed and unsupported files", () => {
    expect(inspectImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeUndefined();
    expect(inspectImage(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 0, 0, 0, 0, 0, 0]))).toBeUndefined();
    expect(inspectImage(new TextEncoder().encode("GIF89a........"))).toBeUndefined();
  });
  it("enforces pixel and dimension limits", () => {
    expect(checkImageLimits({ type: "image/png", width: 9000, height: 10 }, limits)).toMatch(/8000px/);
    expect(checkImageLimits({ type: "image/png", width: 7000, height: 7000 }, limits)).toMatch(/megapixels/);
    expect(checkImageLimits({ type: "image/png", width: 4000, height: 3000 }, limits)).toBeUndefined();
  });
  it("strips EXIF from JPEG while keeping a decodable image", async () => {
    const src = await jpegWithExif();
    expect(has(src, "SECRET-OWNER")).toBe(true);
    const out = stripMetadata(src, "image/jpeg");
    expect(has(out, "SECRET-OWNER")).toBe(false);
    expect((await sharp(Buffer.from(out)).metadata()).width).toBe(64);
  });
});

describe("upload modes", () => {
  const sid = crypto.randomUUID();

  it("disabled mode refuses everything", async () => {
    expect((await acceptUpload(form(sid, await png(10, 10)), deps({ mode: "disabled" }))).status).toBe(404);
  });

  it("images mode stores a metadata-free image under uploads/", async () => {
    const { bucket, m } = memBucket();
    const r = await acceptUpload(form(sid, await jpegWithExif(), "../../etc/passwd.jpg"), deps({ bucket }));
    expect(r.status).toBe(200);
    const key = readyKey(sid, r.body.uploadId as string);
    expect(m.has(key)).toBe(true);
    expect(has(m.get(key)!.bytes, "SECRET-OWNER")).toBe(false);
    expect(m.get(key)!.httpMetadata?.contentDisposition).not.toContain("passwd");
  });

  it("images mode uses the Images binding to re-encode when present", async () => {
    const { bucket, m } = memBucket();
    let called = false;
    const images = { input: () => ({ transform: () => ({ output: async () => ((called = true), { response: () => new Response(new Uint8Array([1, 2, 3])) }) }) }) };
    const r = await acceptUpload(form(sid, await png(20, 20)), deps({ bucket, images }));
    expect(called).toBe(true);
    expect(r.body.type).toBe("image/webp");
    expect([...m.values()][0]!.bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("rejects PDFs, SVG, oversized pixels, too many files and empty files in images mode", async () => {
    const d = deps();
    expect((await acceptUpload(form(sid, new TextEncoder().encode("%PDF-1.7 ...")), d)).status).toBe(415);
    expect((await acceptUpload(form(sid, new TextEncoder().encode("<svg/>")), d)).status).toBe(415);
    expect((await acceptUpload(form(sid, await png(9000, 10)), d)).status).toBe(400);
    expect((await acceptUpload(form(sid, new Uint8Array()), d)).status).toBe(413);
    const many = deps();
    for (let i = 0; i < 3; i++) expect((await acceptUpload(form(sid, await png(10, 10)), many)).status).toBe(200);
    expect((await acceptUpload(form(sid, await png(10, 10)), many)).status).toBe(400);
  });

  it("production refuses images without the Images binding", async () => {
    expect((await acceptUpload(form(sid, await png(10, 10)), deps({ production: true }))).status).toBe(503);
  });

  it("documents mode quarantines PDFs until a scanner clears them", async () => {
    const { bucket, m } = memBucket();
    let verdict: "clean" | "infected" | "error" = "error";
    const scanner: FileScanner = { name: "fake", scan: async () => ({ verdict }) };
    const tasks: Array<() => Promise<unknown>> = [];
    const r = await acceptUpload(form(sid, new TextEncoder().encode("%PDF-1.7 hello")), deps({ bucket, mode: "documents", scanner, defer: (t) => tasks.push(t) }));
    const uid = r.body.uploadId as string;
    expect(r.body.stage).toBe("quarantine");
    expect(m.has(quarantineKey(sid, uid))).toBe(true);
    await Promise.all(tasks.map((t) => t()));
    expect((await uploadStates(bucket, sid, [uid]))[0]?.stage).toBe("quarantine"); // scan error → stays quarantined
    expect(m.get(quarantineKey(sid, uid))!.customMetadata?.scanAttempts).toBe("1");
    verdict = "clean";
    await scanQuarantined(bucket, scanner, quarantineKey(sid, uid));
    expect((await uploadStates(bucket, sid, [uid]))[0]?.stage).toBe("ready");
    expect(m.has(quarantineKey(sid, uid))).toBe(false);
  });

  it("infected documents are deleted", async () => {
    const { bucket, m } = memBucket();
    const scanner: FileScanner = { name: "fake", scan: async () => ({ verdict: "infected", detail: "Eicar-Test-Signature" }) };
    const tasks: Array<() => Promise<unknown>> = [];
    await acceptUpload(form(sid, new TextEncoder().encode("%PDF-1.4 X5O!P%@AP")), deps({ bucket, mode: "documents", scanner, defer: (t) => tasks.push(t) }));
    await Promise.all(tasks.map((t) => t()));
    expect(m.size).toBe(0);
  });

  it("production refuses documents without a scanner", async () => {
    expect((await acceptUpload(form(sid, new TextEncoder().encode("%PDF-1.7")), deps({ mode: "documents", production: true, images: { input: () => { throw new Error("unused"); } } }))).status).toBe(503);
  });
});

describe("upload configuration gates", () => {
  const codes = (env: Parameters<typeof readConfig>[0]) => readConfig(env).problems.map((p) => p.code);
  it("production images mode requires the Images binding; documents require a scanner", () => {
    expect(codes(productionEnv({ UPLOAD_MODE: "images", UPLOADS: {} as R2Bucket }))).toContain("images_binding_missing");
    expect(codes(productionEnv({ UPLOAD_MODE: "documents", UPLOADS: {} as R2Bucket, IMAGES: {} as never }))).toContain("scanner_missing");
    expect(codes(productionEnv({ UPLOAD_MODE: "documents", UPLOADS: {} as R2Bucket, IMAGES: {} as never, SCANNER_URL: "https://scan.internal", SCANNER_SECRET: "x" }))).toEqual([]);
  });
  it("disabled is the default", () => {
    expect(readConfig(baseEnv()).uploads.mode).toBe("disabled");
  });
});
