import { describe, expect, test } from "bun:test";
import { cdnKey, cdnRead, cdnRemove, cdnUpload, cdnUploadsOn } from "./cdn";
import { cdnFileId, isHostedPhoto } from "./media-url";

const id = "0199a0b1-aaaa-bbbb-cccc-0123456789ab";
const url = `https://cdn.hackclub.com/${id}/ab12.jpg`;
const key = "sk_cdn_test";

// A stand-in for fetch: it records each call and answers in turn.
function fake(...answers: Response[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const request = (async (address: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(address), init });
    return answers.shift() ?? new Response(null, { status: 500 });
  }) as typeof fetch;
  return { calls, request };
}

describe("the CDN key", () => {
  test("is never used under a test run", () => {
    expect(cdnKey({ NODE_ENV: "test", LOADOUT_HACKCLUB_CDN_KEY: key })).toBeNull();
    expect(cdnKey({ NODE_ENV: "production", LOADOUT_HACKCLUB_CDN_KEY: ` ${key} ` })).toBe(key);
    expect(cdnKey({ NODE_ENV: "production" })).toBeNull();
  });
});

describe("the CDN switch", () => {
  test("uploads go there only with the switch on and a key", () => {
    const env = { NODE_ENV: "production", LOADOUT_HACKCLUB_CDN: "on", LOADOUT_HACKCLUB_CDN_KEY: key };
    expect(cdnUploadsOn(env)).toBe(true);
    expect(cdnUploadsOn({ ...env, LOADOUT_HACKCLUB_CDN: undefined })).toBe(false);
    expect(cdnUploadsOn({ ...env, LOADOUT_HACKCLUB_CDN: "true" })).toBe(false);
    expect(cdnUploadsOn({ ...env, LOADOUT_HACKCLUB_CDN_KEY: "" })).toBe(false);
  });
});

describe("the CDN", () => {
  test("uploads one file with the key and gives back its address", async () => {
    const { calls, request } = fake(Response.json({ id, url }, { status: 201 }));
    expect(await cdnUpload(Buffer.from("img"), "ab12.jpg", "image/jpeg", { key, request })).toBe(url);
    expect(calls[0].url).toBe("https://cdn.hackclub.com/api/v4/upload");
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${key}`);
    expect(calls[0].init?.body).toBeInstanceOf(FormData);
  });

  test("refuses a refused upload and an address that is not its own", async () => {
    await expect(cdnUpload(Buffer.from("img"), "a.jpg", "image/jpeg", { key, request: fake(new Response(null, { status: 402 })).request })).rejects.toThrow("402");
    await expect(cdnUpload(Buffer.from("img"), "a.jpg", "image/jpeg", { key, request: fake(Response.json({ url: "https://evil.example/a.jpg" })).request })).rejects.toThrow("unexpected");
  });

  test("deletes by the id in the address, and a file already gone is fine", async () => {
    const { calls, request } = fake(new Response(null, { status: 404 }));
    await cdnRemove(url, { key, request });
    expect(calls[0].url).toBe(`https://cdn.hackclub.com/api/v4/upload/${id}`);
    expect(calls[0].init?.method).toBe("DELETE");
  });

  test("only ever reads or deletes its own addresses", async () => {
    const { calls, request } = fake();
    expect(await cdnRead("https://evil.example/x/y.jpg", { request })).toBeNull();
    await cdnRemove("project/file.jpg", { key, request });
    expect(calls).toHaveLength(0);
    expect(cdnFileId(`${url}?x=1`)).toBeNull();
    expect(cdnFileId(`https://cdn.hackclub.com.evil.example/${id}/a.jpg`)).toBeNull();
    expect(isHostedPhoto("/api/journal-media/abc123")).toBe(true);
    expect(isHostedPhoto("/api/journal-media/../../x")).toBe(false);
  });
});
