import { describe, expect, test } from "bun:test";
import { downloadAvatar, type DownloadDeps } from "./download";

const START = "https://avatars.slack-edge.com/2026-12-01/ada_512.png";
const MAX = 1024;

type Seen = { url: string; init: RequestInit | undefined };

// A fake fetch that answers from a script, one response per call, and records each request it was given.
function scripted(responses: (() => Response | Promise<Response>)[]): { fetch: typeof fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  let next = 0;
  const fake = async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(input), init });
    const answer = responses[next++];
    if (!answer) throw new Error("no more scripted responses");
    return answer();
  };
  return { fetch: fake as unknown as typeof fetch, seen };
}

const deps = (fake: typeof fetch, over: Partial<DownloadDeps> = {}): DownloadDeps => ({ fetch: fake, timeoutMs: 2000, maxBytes: MAX, maxRedirects: 3, ...over });
const picture = (size = 10) => () => new Response(new Uint8Array(size).fill(7), { status: 200 });
const redirect = (location: string) => () => new Response(null, { status: 302, headers: { location } });

describe("downloadAvatar", () => {
  test("returns the bytes of a picture from a Slack avatar host", async () => {
    const { fetch, seen } = scripted([picture(12)]);
    const got = await downloadAvatar(START, deps(fetch));
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.bytes.length).toBe(12);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe(START);
  });

  test("sends no headers at all, so no token or cookie goes with the request", async () => {
    const { fetch, seen } = scripted([picture()]);
    await downloadAvatar(START, deps(fetch));
    expect(seen[0]?.init?.headers).toBeUndefined();
    expect(seen[0]?.init?.redirect).toBe("manual");
  });

  test("follows a redirect to another Slack avatar host", async () => {
    const { fetch, seen } = scripted([redirect("https://ca.slack-edge.com/T1-U1-abc-512"), picture(5)]);
    expect((await downloadAvatar(START, deps(fetch))).ok).toBe(true);
    expect(seen.map((s) => s.url)).toEqual([START, "https://ca.slack-edge.com/T1-U1-abc-512"]);
  });

  test("refuses a redirect to any other host, and never requests it", async () => {
    const { fetch, seen } = scripted([redirect("https://evil.example.test/x.png")]);
    expect(await downloadAvatar(START, deps(fetch))).toEqual({ ok: false, reason: "host" });
    expect(seen).toHaveLength(1);
  });

  test("refuses a redirect to plain http", async () => {
    const { fetch, seen } = scripted([redirect("http://avatars.slack-edge.com/x.png")]);
    expect(await downloadAvatar(START, deps(fetch))).toEqual({ ok: false, reason: "host" });
    expect(seen).toHaveLength(1);
  });

  test("stops after the redirect limit", async () => {
    const hop = redirect(START);
    const { fetch, seen } = scripted([hop, hop, hop, hop, hop]);
    expect(await downloadAvatar(START, deps(fetch, { maxRedirects: 3 }))).toEqual({ ok: false, reason: "http" });
    expect(seen).toHaveLength(4);
  });

  test("a declared size over the cap is refused before the body is read", async () => {
    const { fetch } = scripted([() => new Response(new Uint8Array(10), { status: 200, headers: { "content-length": String(MAX + 1) } })]);
    expect(await downloadAvatar(START, deps(fetch))).toEqual({ ok: false, reason: "too_large" });
  });

  test("a body that grows past the cap while streaming is stopped", async () => {
    const chunk = new Uint8Array(400);
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk);
      },
    });
    const { fetch } = scripted([() => new Response(stream, { status: 200 })]);
    expect(await downloadAvatar(START, deps(fetch))).toEqual({ ok: false, reason: "too_large" });
  });

  test("a body that never finishes is cut off by the one timeout", async () => {
    const stalled = new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => undefined) });
    const { fetch } = scripted([() => new Response(stalled, { status: 200 })]);
    const started = Date.now();
    expect(await downloadAvatar(START, deps(fetch, { timeoutMs: 40 }))).toEqual({ ok: false, reason: "timeout" });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("an error status is an http failure", async () => {
    const { fetch } = scripted([() => new Response("nope", { status: 404 })]);
    expect(await downloadAvatar(START, deps(fetch))).toEqual({ ok: false, reason: "http" });
  });

  test("a network error is a plain failure, never a throw", async () => {
    const broken = (async () => {
      throw new Error("socket closed");
    }) as unknown as typeof fetch;
    expect(await downloadAvatar(START, deps(broken))).toEqual({ ok: false, reason: "failed" });
  });

  test("a URL that is not an avatar host is refused without any request", async () => {
    const { fetch, seen } = scripted([]);
    expect(await downloadAvatar("https://evil.example.test/x.png", deps(fetch))).toEqual({ ok: false, reason: "host" });
    expect(seen).toHaveLength(0);
  });
});
