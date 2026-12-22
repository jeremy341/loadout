import { describe, expect, test } from "bun:test";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { avatarUrl, parseAvatarRequest, pictureFormat, pictureSize, pixelate, withinPictureLimits, type Picture } from "./rules";

const MEMBER = "U0123ABCDEF";

function png(width: number, height: number): Uint8Array {
  const image = new PNG({ width, height });
  return new Uint8Array(PNG.sync.write(image));
}

function jpegOf(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 4).fill(200);
  return jpeg.encode({ width, height, data }, 80).data;
}

describe("parseAvatarRequest", () => {
  test("with nothing it uses the default size", () => {
    expect(parseAvatarRequest("")).toEqual({ ok: true, value: { size: 8 } });
    expect(parseAvatarRequest("   ")).toEqual({ ok: true, value: { size: 8 } });
  });

  test("takes a size from 2 to 64", () => {
    expect(parseAvatarRequest("2")).toEqual({ ok: true, value: { size: 2 } });
    expect(parseAvatarRequest(" 12 ")).toEqual({ ok: true, value: { size: 12 } });
    expect(parseAvatarRequest("64")).toEqual({ ok: true, value: { size: 64 } });
  });

  test("a size outside 2 to 64, or not a whole number, is a size error", () => {
    for (const size of ["1", "65", "8.5", "0x10", "-3", "twelve"]) {
      expect(parseAvatarRequest(size)).toEqual({ ok: false, reason: "size" });
    }
  });

  test("a Slack mention names whose picture to use, with or without a size", () => {
    expect(parseAvatarRequest(`<@${MEMBER}>`)).toEqual({ ok: true, value: { size: 8, target: MEMBER } });
    expect(parseAvatarRequest(`<@${MEMBER}|ada> 12`)).toEqual({ ok: true, value: { size: 12, target: MEMBER } });
    expect(parseAvatarRequest(MEMBER)).toEqual({ ok: true, value: { size: 8, target: MEMBER } });
    expect(parseAvatarRequest(`<@${MEMBER}> 99`)).toEqual({ ok: false, reason: "size" });
  });

  test("a typed name that is not a mention, two names, or too many words, is a usage error", () => {
    for (const text of ["@ada", "8 extra", `<@${MEMBER}> <@${MEMBER}>`, `12 <@${MEMBER}>`, `<@${MEMBER}> 12 extra`, "<@USLACKBOT>"]) {
      expect(parseAvatarRequest(text)).toEqual({ ok: false, reason: "usage" });
    }
  });
});

describe("pictureFormat and pictureSize", () => {
  test("reads a PNG's format and size from its header", () => {
    const bytes = png(3, 5);
    expect(pictureFormat(bytes)).toBe("png");
    expect(pictureSize(bytes)).toEqual({ width: 3, height: 5 });
  });

  test("reads a JPEG's format and size from its frame header", () => {
    const bytes = jpegOf(7, 9);
    expect(pictureFormat(bytes)).toBe("jpeg");
    expect(pictureSize(bytes)).toEqual({ width: 7, height: 9 });
  });

  test("anything else is no format, and a cut-short header has no size", () => {
    expect(pictureFormat(new TextEncoder().encode("GIF89a........"))).toBeNull();
    expect(pictureSize(new TextEncoder().encode("GIF89a........"))).toBeNull();
    expect(pictureSize(png(3, 5).subarray(0, 20))).toBeNull();
  });
});

describe("withinPictureLimits", () => {
  test("allows up to 4096 pixels a side, and nothing empty", () => {
    expect(withinPictureLimits({ width: 4096, height: 4096 })).toBe(true);
    expect(withinPictureLimits({ width: 4097, height: 10 })).toBe(false);
    expect(withinPictureLimits({ width: 10, height: 4097 })).toBe(false);
    expect(withinPictureLimits({ width: 0, height: 10 })).toBe(false);
  });

  test("a large PNG header is refused without the picture being decoded", () => {
    const header = png(1, 1);
    // Rewrite the IHDR width to 5000 in place; the rest of the file is not read by the header check.
    new DataView(header.buffer).setUint32(16, 5000);
    expect(withinPictureLimits(pictureSize(header) ?? { width: 0, height: 0 })).toBe(false);
  });
});

describe("avatarUrl", () => {
  test("allows https on Slack's avatar hosts", () => {
    expect(avatarUrl("https://avatars.slack-edge.com/2026-12-01/abc_512.png")?.hostname).toBe("avatars.slack-edge.com");
    expect(avatarUrl("https://ca.slack-edge.com/T0000-U0000-abc-512")?.hostname).toBe("ca.slack-edge.com");
  });

  test("refuses other hosts, lookalike hosts, plain http, credentials and other ports", () => {
    expect(avatarUrl("https://evil.example.test/a.png")).toBeNull();
    expect(avatarUrl("https://avatars.slack-edge.com.evil.example.test/a.png")).toBeNull();
    expect(avatarUrl("https://evil.example.test@avatars.slack-edge.com/a.png")).toBeNull();
    expect(avatarUrl("http://avatars.slack-edge.com/a.png")).toBeNull();
    expect(avatarUrl("https://avatars.slack-edge.com:8443/a.png")).toBeNull();
    expect(avatarUrl("not a url")).toBeNull();
  });
});

describe("pixelate", () => {
  // A 2 x 2 picture: red, green, blue, white, in reading order.
  const picture: Picture = {
    width: 2,
    height: 2,
    data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255]),
  };

  test("draws each cell as a solid block, so the corners keep the four colours", () => {
    const out = pixelate(picture, 2);
    expect(out.width).toBe(512);
    expect(out.height).toBe(512);
    const at = (x: number, y: number) => Array.from(out.data.subarray((y * out.width + x) * 4, (y * out.width + x) * 4 + 4));
    expect(at(0, 0)).toEqual([255, 0, 0, 255]);
    expect(at(511, 0)).toEqual([0, 255, 0, 255]);
    expect(at(0, 511)).toEqual([0, 0, 255, 255]);
    expect(at(511, 511)).toEqual([255, 255, 255, 255]);
  });

  test("the output is size times a whole block a side, and no colour is blended", () => {
    const out = pixelate(picture, 3);
    expect(out.width).toBe(3 * Math.floor(512 / 3));
    const colours = new Set<string>();
    for (let i = 0; i < out.data.length; i += 4) colours.add(Array.from(out.data.subarray(i, i + 4)).join(","));
    expect(colours.size).toBeLessThanOrEqual(4);
  });

  test("a picture narrower than the size still fills every cell, never reading past the edge", () => {
    const thin: Picture = { width: 5, height: 1, data: new Uint8Array(5 * 4).fill(128) };
    const out = pixelate(thin, 64);
    expect(out.width).toBe(64 * 8);
    expect(out.data.length).toBe(out.width * out.height * 4);
    expect(out.data.every((byte) => byte === 128 || byte === 255)).toBe(true);
  });
});
