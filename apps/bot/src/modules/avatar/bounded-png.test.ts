import { describe, expect, test } from "bun:test";
import { PNG } from "pngjs";
import { boundedPng } from "./rules";

const real = () => new Uint8Array(PNG.sync.write(new PNG({ width: 4, height: 4 })));

describe("boundedPng", () => {
  test("accepts an ordinary picture", () => {
    expect(boundedPng(real())).toBe(true);
  });

  test("refuses an interlaced picture", () => {
    const bytes = real();
    bytes[28] = 1;
    expect(boundedPng(bytes)).toBe(false);
  });

  test("refuses a second IHDR chunk", () => {
    const bytes = real();
    // Signature (8) and the first IHDR chunk (25), then that chunk again before the rest.
    const twice = new Uint8Array([...bytes.subarray(0, 33), ...bytes.subarray(8, 33), ...bytes.subarray(33)]);
    expect(boundedPng(twice)).toBe(false);
  });
});
