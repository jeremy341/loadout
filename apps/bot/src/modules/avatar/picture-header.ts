// Binary format and dimension checks run before image decoding.

export const PICTURE_MAX_SIDE = 4096;
export type PictureSize = { width: number; height: number };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_IHDR = [0x49, 0x48, 0x44, 0x52];
// Start-of-frame markers that carry the picture size (baseline, extended and progressive; not DHT, JPG or DAC).
const JPEG_FRAME_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
// Markers that stand alone: start of image, end of image, temporary, and the restart markers.
const JPEG_STANDALONE_MARKERS = new Set([0x01, 0xd8, 0xd9, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7]);

function matchesAt(bytes: Uint8Array, at: number, signature: readonly number[]): boolean {
  return signature.every((byte, i) => bytes[at + i] === byte);
}

function uint32(bytes: Uint8Array, at: number): number {
  return ((bytes[at] ?? 0) * 0x1000000) + (((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0));
}

function uint16(bytes: Uint8Array, at: number): number {
  return ((bytes[at] ?? 0) << 8) | (bytes[at + 1] ?? 0);
}

// The picture's format from its first bytes. Anything that is not PNG or JPEG is null, and is refused.
export function pictureFormat(bytes: Uint8Array): "png" | "jpeg" | null {
  if (matchesAt(bytes, 0, PNG_SIGNATURE)) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  return null;
}

// The picture's size from its header only. A header that is cut short or has no size is null.
export function pictureSize(bytes: Uint8Array): PictureSize | null {
  const format = pictureFormat(bytes);
  if (format === "png") return pngSize(bytes);
  if (format === "jpeg") return jpegSize(bytes);
  return null;
}

function pngSize(bytes: Uint8Array): PictureSize | null {
  if (bytes.length < 24 || !matchesAt(bytes, 12, PNG_IHDR)) return null;
  return { width: uint32(bytes, 16), height: uint32(bytes, 20) };
}

function jpegFrameSize(bytes: Uint8Array, at: number): PictureSize | null {
  if (at + 9 > bytes.length) return null;
  return { height: uint16(bytes, at + 5), width: uint16(bytes, at + 7) };
}

// Walks the JPEG's segments until the frame header. Each step moves on by at least one byte, so the walk always ends.
function jpegSize(bytes: Uint8Array): PictureSize | null {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    if (JPEG_FRAME_MARKERS.has(marker)) return jpegFrameSize(bytes, at);
    at += jpegStep(bytes, at, marker);
  }
  return null;
}

// How far to move past a marker: a fill byte is one, a standalone marker two, and any other segment its declared length plus two.
function jpegStep(bytes: Uint8Array, at: number, marker: number): number {
  if (marker === 0xff) return 1;
  if (JPEG_STANDALONE_MARKERS.has(marker)) return 2;
  return 2 + uint16(bytes, at + 2);
}

// Both sides from 1 to the limit, so a zero or absurd header is refused before any decoding.
export function withinPictureLimits(size: PictureSize): boolean {
  const sideOk = (side: number) => side >= 1 && side <= PICTURE_MAX_SIDE;
  return sideOk(size.width) && sideOk(size.height);
}

// The PNG decoder caps the memory it inflates into only for a picture that is not interlaced, and it lets a later IHDR chunk
// replace the first. So a PNG is decoded only with one 13-byte IHDR chunk and no interlacing; anything else is refused.
export function boundedPng(bytes: Uint8Array): boolean {
  if (uint32(bytes, 8) !== 13 || bytes[28] !== 0) return false;
  // 33 is the first chunk after IHDR. Each chunk is its data plus 12 bytes, so the walk always moves forward.
  for (let at = 33; at + 8 <= bytes.length; at += 12 + uint32(bytes, at)) {
    if (matchesAt(bytes, at + 4, PNG_IHDR)) return false;
  }
  return true;
}
