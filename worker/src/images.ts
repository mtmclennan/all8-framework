/**
 * Image upload safety: strict header parsing, pixel limits before any decode,
 * and metadata removal.
 *
 * Re-encoding (decode → re-encode → strip all metadata) is done by the
 * Cloudflare Images binding when it is configured (required for production
 * "images" mode, enforced by config validation). Without it — development and
 * tests only — `stripMetadata` removes EXIF/XMP/comments structurally.
 */
export type ImageType = "image/jpeg" | "image/png" | "image/webp";
export type ImageInfo = { type: ImageType; width: number; height: number };

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u32be = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const ascii = (b: Uint8Array, i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));

/** Reads type and dimensions from the header without decoding pixels. Returns undefined for malformed or unsupported files. */
export function inspectImage(b: Uint8Array): ImageInfo | undefined {
  // PNG: signature + IHDR first
  if (b.length > 33 && b[0] === 0x89 && ascii(b, 1, "PNG\r\n\x1a\n") && ascii(b, 12, "IHDR")) {
    const width = u32be(b, 16);
    const height = u32be(b, 20);
    return width && height ? { type: "image/png", width, height } : undefined;
  }
  // JPEG: walk segments to the first SOFn
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return undefined;
      const marker = b[i + 1]!;
      if (marker === 0xd9 || marker === 0xda) return undefined; // EOI/SOS before SOF → malformed
      const len = u16be(b, i + 2);
      if (len < 2) return undefined;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = u16be(b, i + 5);
        const width = u16be(b, i + 7);
        return width && height ? { type: "image/jpeg", width, height } : undefined;
      }
      i += 2 + len;
    }
    return undefined;
  }
  // WebP: RIFF....WEBP + VP8 / VP8L / VP8X
  if (b.length > 30 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) {
    if (ascii(b, 12, "VP8X")) return { type: "image/webp", width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
    if (ascii(b, 12, "VP8L") && b[20] === 0x2f) {
      const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
      return { type: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (ascii(b, 12, "VP8 ") && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { type: "image/webp", width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    }
  }
  return undefined;
}

export type ImageLimits = { maxPixels: number; maxDimension: number };

export function checkImageLimits(info: ImageInfo, limits: ImageLimits): string | undefined {
  if (info.width > limits.maxDimension || info.height > limits.maxDimension) return `Images must be at most ${limits.maxDimension}px on each side.`;
  if (info.width * info.height > limits.maxPixels) return `Images must be at most ${Math.round(limits.maxPixels / 1e6)} megapixels.`;
  return undefined;
}

/**
 * Removes metadata without decoding. JPEG: drops APP1 (EXIF/XMP, incl. GPS), APP3–APP15 and
 * comments; keeps APP0 (JFIF) and APP2 only when it is an ICC colour profile. PNG: drops
 * tEXt/zTXt/iTXt/eXIf/tIME chunks. Image data is copied unchanged.
 */
export function stripMetadata(b: Uint8Array, type: ImageType): Uint8Array {
  if (type === "image/jpeg") {
    const parts: Uint8Array[] = [b.subarray(0, 2)];
    let i = 2;
    while (i + 4 <= b.length && b[i] === 0xff) {
      const marker = b[i + 1]!;
      if (marker === 0xda) {
        parts.push(b.subarray(i)); // start of scan: copy the rest unchanged
        break;
      }
      const len = u16be(b, i + 2);
      const isIcc = marker === 0xe2 && ascii(b, i + 4, "ICC_PROFILE");
      const keep = isIcc || !((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe);
      if (keep) parts.push(b.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    return concat(parts);
  }
  if (type === "image/png") {
    const drop = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);
    const parts: Uint8Array[] = [b.subarray(0, 8)];
    let i = 8;
    while (i + 12 <= b.length) {
      const len = u32be(b, i);
      const name = String.fromCharCode(b[i + 4]!, b[i + 5]!, b[i + 6]!, b[i + 7]!);
      const end = i + 12 + len;
      if (end > b.length) break;
      if (!drop.has(name)) parts.push(b.subarray(i, end));
      i = end;
      if (name === "IEND") break;
    }
    return concat(parts);
  }
  return b; // WebP metadata is only removed by re-encoding (Images binding)
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Minimal shape of the Cloudflare Images binding used for re-encoding. */
export type ImagesBinding = {
  input(stream: ReadableStream): { transform(opts: Record<string, unknown>): { output(opts: { format: string; quality?: number }): Promise<{ response(): Response }> } };
};

/** Full decode → re-encode to WebP with all metadata dropped. Throws if the image cannot be decoded. */
export async function reencode(images: ImagesBinding, bytes: Uint8Array, maxDimension: number): Promise<Uint8Array> {
  const stream = new Response(bytes).body!;
  const result = await images.input(stream).transform({ width: maxDimension, height: maxDimension, fit: "scale-down", metadata: "none" }).output({ format: "image/webp", quality: 82 });
  return new Uint8Array(await result.response().arrayBuffer());
}
