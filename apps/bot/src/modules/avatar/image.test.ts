import { describe, expect, test } from "bun:test";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { decodePicture, encodePng } from "./image";
import { pictureFormat, pictureSize } from "./rules";

describe("encodePng and decodePicture", () => {
  test("a PNG round-trips to the same pixels", () => {
    const data = new Uint8Array([10, 20, 30, 255, 40, 50, 60, 128, 70, 80, 90, 255, 100, 110, 120, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const bytes = encodePng({ width: 3, height: 2, data });
    expect(pictureFormat(bytes)).toBe("png");
    const back = decodePicture(bytes, "png");
    expect(back.width).toBe(3);
    expect(back.height).toBe(2);
    expect(Array.from(back.data)).toEqual(Array.from(data));
  });

  test("a JPEG decodes to RGBA pixels of the same size", () => {
    const data = new Uint8Array(16 * 8 * 4).fill(180);
    const bytes = jpeg.encode({ width: 16, height: 8, data }, 90).data;
    const back = decodePicture(bytes, "jpeg");
    expect(back.width).toBe(16);
    expect(back.height).toBe(8);
    expect(back.data.length).toBe(16 * 8 * 4);
    expect(pictureSize(bytes)).toEqual({ width: 16, height: 8 });
  });

  test("a corrupt PNG throws, so the caller can refuse it", () => {
    const bytes = encodePng({ width: 4, height: 4, data: new Uint8Array(4 * 4 * 4).fill(9) });
    const broken = bytes.slice(0, 40);
    expect(() => decodePicture(broken, "png")).toThrow();
  });

  test("the encoded picture is a PNG that other readers accept", () => {
    const bytes = encodePng({ width: 2, height: 2, data: new Uint8Array(16).fill(255) });
    const parsed = PNG.sync.read(Buffer.from(bytes));
    expect([parsed.width, parsed.height]).toEqual([2, 2]);
  });
});
