import { describe, expect, test } from "bun:test";
import { checkLapseUrl, MAX_LAPSE_URL_LENGTH, parseLapseHosts, validateLapseUrl } from "./lapse";

describe("parseLapseHosts", () => {
  test("an empty setting leaves HTTPS hosts unverified", () => {
    expect(parseLapseHosts(undefined)).toEqual([]);
    expect(parseLapseHosts("  ,  ")).toEqual([]);
    expect(validateLapseUrl("https://video.example.test/watch", [])).toEqual({
      ok: true,
      value: "https://video.example.test/watch",
      verified: false,
    });
  });

  test("normalizes configured host names and verifies exact host matches", () => {
    const hosts = parseLapseHosts(" Lapse.Hackclub.com, video.example.test ");
    expect(hosts).toEqual(["lapse.hackclub.com", "video.example.test"]);
    expect(validateLapseUrl("https://lapse.hackclub.com/watch", hosts)).toEqual({
      ok: true,
      value: "https://lapse.hackclub.com/watch",
      verified: true,
    });
    expect(validateLapseUrl("https://sub.lapse.hackclub.com/watch", hosts).ok).toBe(false);
  });

  test("rejects configuration entries that are not host names", () => {
    expect(() => parseLapseHosts("https://lapse.hackclub.com/path")).toThrow();
    expect(() => parseLapseHosts("127.0.0.1")).toThrow();
  });
});

describe("validateLapseUrl", () => {
  test("accepts only HTTPS URLs without userinfo", () => {
    for (const url of ["javascript:alert(1)", "data:text/plain,x", "http://video.example.test/watch", "https://user:pass@video.example.test/watch", "https://@video.example.test/watch"]) {
      expect(validateLapseUrl(url, []).ok).toBe(false);
    }
  });

  test("rejects URLs longer than the fixed limit", () => {
    const longUrl = `https://video.example.test/${"x".repeat(MAX_LAPSE_URL_LENGTH)}`;
    expect(validateLapseUrl(longUrl, [])).toMatchObject({ ok: false });
  });

  test("rejects a host that is not in the configured list", () => {
    expect(validateLapseUrl("https://elsewhere.example.test/watch", ["lapse.hackclub.com"]).ok).toBe(false);
  });

  test("keeps the existing optional journal field behavior for an empty value", () => {
    expect(checkLapseUrl("")).toEqual({ ok: true, value: null });
    expect(checkLapseUrl(null)).toEqual({ ok: true, value: null });
    expect(checkLapseUrl(undefined)).toEqual({ ok: true, value: null });
    expect(checkLapseUrl("https://clips.example.test/watch")).toEqual({
      ok: true,
      value: "https://clips.example.test/watch",
    });
  });
});
