import { hmacHex, safeEqual } from "./crypto";
import { checkImageLimits, inspectImage, reencode, stripMetadata, type ImagesBinding } from "./images";
import type { FileScanner } from "./scanner";

/**
 * Optional uploads, three modes (site.json → uploads.mode):
 *  disabled  – default; /api/uploads returns 404.
 *  images    – JPEG/PNG/WebP only. Header parsed and pixel limits checked
 *              before decoding; re-encoded to WebP with metadata removed
 *              (Cloudflare Images binding; structural metadata strip in dev).
 *  documents – images as above, plus PDF. PDFs go to quarantine/ and become
 *              downloadable only after a configured scanner reports clean.
 * Storage is a private R2 bucket; keys are random UUIDs bound to the
 * submission; the business opens files through expiring HMAC-signed links.
 */
export type UploadMode = "disabled" | "images" | "documents";
export type UploadLimits = { maxFiles: number; maxBytes: number; maxPixels: number; maxDimension: number };
export type UploadDeps = {
  bucket: R2Bucket;
  mode: UploadMode;
  limits: UploadLimits;
  production: boolean;
  images?: ImagesBinding;
  scanner?: FileScanner;
  defer: (task: () => Promise<unknown>) => void;
};

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const isUuid = (s: string | null | undefined): s is string => Boolean(s && UUID.test(s));
export const readyKey = (sid: string, uid: string) => `uploads/${sid}/${uid}`;
export const quarantineKey = (sid: string, uid: string) => `quarantine/${sid}/${uid}`;
/** Back-compat alias used by older code paths. */
export const objectKey = readyKey;

export function sniffDocument(b: Uint8Array): "application/pdf" | undefined {
  return [..."%PDF-"].every((c, k) => b[k] === c.charCodeAt(0)) ? "application/pdf" : undefined;
}

type Result = { status: number; body: Record<string, unknown> };
const fail = (status: number, message: string): Result => ({ status, body: { ok: false, message } });

async function countExisting(bucket: R2Bucket, sid: string, limit: number) {
  const [a, b] = await Promise.all([bucket.list({ prefix: `uploads/${sid}/`, limit: limit + 1 }), bucket.list({ prefix: `quarantine/${sid}/`, limit: limit + 1 })]);
  return a.objects.length + b.objects.length;
}

export async function acceptUpload(form: FormData, d: UploadDeps): Promise<Result> {
  if (d.mode === "disabled") return fail(404, "Uploads are not enabled.");
  const sid = form.get("submissionId");
  const file = form.get("file");
  if (typeof sid !== "string" || !isUuid(sid)) return fail(400, "Invalid submission.");
  if (!(file instanceof File)) return fail(400, "No file received.");
  if (file.size === 0 || file.size > d.limits.maxBytes) return fail(413, `Files must be smaller than ${Math.round(d.limits.maxBytes / 1048576)} MB.`);
  if ((await countExisting(d.bucket, sid, d.limits.maxFiles)) >= d.limits.maxFiles) return fail(400, `You can attach up to ${d.limits.maxFiles} files.`);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const uploadId = crypto.randomUUID();
  const meta = { submissionId: sid, uploadedAt: new Date().toISOString() };
  const info = inspectImage(bytes);

  if (info) {
    const limitError = checkImageLimits(info, d.limits);
    if (limitError) return fail(400, limitError);
    let out: Uint8Array;
    let type: string = info.type;
    if (d.images) {
      try {
        out = await reencode(d.images, bytes, d.limits.maxDimension);
        type = "image/webp";
      } catch {
        return fail(415, "This image could not be read. Please try a different file.");
      }
    } else if (d.production) {
      return fail(503, "Image uploads are temporarily unavailable.");
    } else {
      out = stripMetadata(bytes, info.type);
    }
    const ext = type === "image/webp" ? "webp" : type === "image/png" ? "png" : "jpg";
    await d.bucket.put(readyKey(sid, uploadId), out, {
      httpMetadata: { contentType: type, contentDisposition: `attachment; filename="photo-${uploadId.slice(0, 8)}.${ext}"` },
      customMetadata: { ...meta, stage: "ready", width: String(info.width), height: String(info.height) },
    });
    return { status: 200, body: { ok: true, uploadId, type, stage: "ready" } };
  }

  const doc = d.mode === "documents" ? sniffDocument(bytes) : undefined;
  if (!doc) return fail(415, d.mode === "documents" ? "Only JPEG, PNG or WebP photos and PDF documents can be attached." : "Only JPEG, PNG or WebP photos can be attached.");
  if (!d.scanner) {
    // Documents are never accepted without a scanner in production; in development they stay quarantined.
    if (d.production) return fail(503, "Document uploads are temporarily unavailable.");
  }
  const key = quarantineKey(sid, uploadId);
  await d.bucket.put(key, bytes, {
    httpMetadata: { contentType: doc, contentDisposition: `attachment; filename="document-${uploadId.slice(0, 8)}.pdf"` },
    customMetadata: { ...meta, stage: "quarantine", scanAttempts: "0" },
  });
  if (d.scanner) {
    const scanner = d.scanner;
    d.defer(() => scanQuarantined(d.bucket, scanner, key));
  }
  return { status: 200, body: { ok: true, uploadId, type: doc, stage: "quarantine" } };
}

/** Scans one quarantined object: clean → moved to uploads/, infected → deleted, error → left for retry. */
export async function scanQuarantined(bucket: R2Bucket, scanner: FileScanner, key: string): Promise<"clean" | "infected" | "error" | "missing"> {
  const obj = await bucket.get(key);
  if (!obj) return "missing";
  const bytes = new Uint8Array(await obj.arrayBuffer());
  const result = await scanner.scan({ key, bytes, contentType: obj.httpMetadata?.contentType ?? "application/octet-stream" });
  const [, sid, uid] = key.split("/");
  if (result.verdict === "clean" && sid && uid) {
    await bucket.put(readyKey(sid, uid), bytes, { httpMetadata: obj.httpMetadata, customMetadata: { ...obj.customMetadata, stage: "ready", scannedBy: scanner.name, scannedAt: new Date().toISOString() } });
    await bucket.delete(key);
  } else if (result.verdict === "infected") {
    await bucket.delete(key);
    console.warn(JSON.stringify({ event: "upload_infected", key, detail: result.detail }));
  } else {
    const attempts = Number(obj.customMetadata?.scanAttempts ?? "0") + 1;
    await bucket.put(key, bytes, { httpMetadata: obj.httpMetadata, customMetadata: { ...obj.customMetadata, scanAttempts: String(attempts), lastScanError: result.detail ?? "error" } });
  }
  return result.verdict;
}

export type UploadState = { id: string; stage: "ready" | "quarantine" | "missing" };

export async function uploadStates(bucket: R2Bucket, sid: string, ids: string[]): Promise<UploadState[]> {
  return Promise.all(
    ids.map(async (id) => {
      const ready = await bucket.head(readyKey(sid, id));
      if (ready?.customMetadata?.submissionId === sid) return { id, stage: "ready" as const };
      const q = await bucket.head(quarantineKey(sid, id));
      if (q?.customMetadata?.submissionId === sid) return { id, stage: "quarantine" as const };
      return { id, stage: "missing" as const };
    }),
  );
}

/** Upload ids that do not belong to this submission. */
export async function verifyUploads(bucket: R2Bucket, sid: string, ids: string[]): Promise<string[]> {
  return (await uploadStates(bucket, sid, ids)).filter((s) => s.stage === "missing").map((s) => s.id);
}

export async function signFileUrl(origin: string, secret: string, submissionId: string, uploadId: string, expiresAt: number): Promise<string> {
  const sig = await hmacHex(secret, `${submissionId}/${uploadId}/${expiresAt}`);
  return `${origin}/api/files/${submissionId}/${uploadId}?exp=${expiresAt}&sig=${sig}`;
}

export async function verifyFileSignature(secret: string, submissionId: string, uploadId: string, exp: string | null, sig: string | null, nowMs: number): Promise<boolean> {
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < nowMs) return false;
  return safeEqual(await hmacHex(secret, `${submissionId}/${uploadId}/${exp}`), sig);
}
