// Turns a PNG or JPEG picture into RGBA pixels, and RGBA pixels into a PNG. Pure JavaScript (pngjs and jpeg-js); no native code.
// API: decodePicture(bytes, format) -> Picture (throws on a corrupt picture); encodePng(picture) -> Uint8Array.
// Callers check the header size first (rules.ts), so the decoders never see a picture above the size limit.
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import type { Picture } from "./rules";

// About 4096 x 4096 pixels, the limit the header check already enforces, with a little room. A second guard for the JPEG decoder.
const JPEG_MAX_MEGAPIXELS = 17;
const JPEG_MAX_MEMORY_MB = 256;

export function decodePicture(bytes: Uint8Array, format: "png" | "jpeg"): Picture {
  if (format === "png") {
    const png = PNG.sync.read(Buffer.from(bytes));
    return { width: png.width, height: png.height, data: png.data };
  }
  const decoded = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: JPEG_MAX_MEGAPIXELS, maxMemoryUsageInMB: JPEG_MAX_MEMORY_MB });
  return { width: decoded.width, height: decoded.height, data: decoded.data };
}

export function encodePng(picture: Picture): Uint8Array {
  const png = new PNG({ width: picture.width, height: picture.height });
  png.data = Buffer.from(picture.data);
  return PNG.sync.write(png);
}
