import { describe, expect, test } from "bun:test";
import { fetchLapsesForHackatimeProject } from "./lapses";

function fakeFetch(answer: unknown, status = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return Response.json(answer, { status });
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("fetchLapsesForHackatimeProject", () => {
  test("requests a mapped project and returns the timelapse fields reviewers use", async () => {
    const { fetchImpl, calls } = fakeFetch({
      ok: true,
      data: {
        timelapses: [
          {
            id: 17,
            name: "Board bring-up",
            duration: 96,
            playbackUrl: "https://media.example.test/board.mp4",
            thumbnailUrl: "https://media.example.test/board.jpg",
          },
        ],
      },
    });

    const recordings = await fetchLapsesForHackatimeProject("12345", "board bring-up", {
      fetch: fetchImpl,
      env: { LOADOUT_LAPSE_API_BASE: "https://api.example.test" } as unknown as NodeJS.ProcessEnv,
    });

    expect(new URL(calls[0]!.url).pathname).toBe("/api/hackatime/timelapsesForProject");
    expect(new URL(calls[0]!.url).searchParams.get("hackatimeUserId")).toBe("12345");
    expect(new URL(calls[0]!.url).searchParams.get("projectKey")).toBe("board bring-up");
    expect(calls[0]!.init?.redirect).toBe("error");
    expect(calls[0]!.init?.cache).toBe("no-store");
    expect(calls[0]!.init?.headers).toEqual({ Accept: "application/json" });
    expect(recordings).toEqual([
      {
        id: "17",
        name: "Board bring-up",
        duration: 96,
        playbackUrl: "https://media.example.test/board.mp4",
        thumbnailUrl: "https://media.example.test/board.jpg",
      },
    ]);
  });

  test("uses the Hack Club API base by default and rejects unsafe media URLs", async () => {
    const { fetchImpl, calls } = fakeFetch({
      ok: true,
      data: {
        timelapses: [
          { id: "unsafe-media", name: "Capture", duration: -1, playbackUrl: "javascript:alert(1)", thumbnailUrl: "http://media.example.test/capture.jpg" },
        ],
      },
    });

    const recordings = await fetchLapsesForHackatimeProject("12345", "board", { fetch: fetchImpl, env: {} });

    expect(new URL(calls[0]!.url).origin).toBe("https://api.lapse.hackclub.com");
    expect(recordings).toEqual([{ id: "unsafe-media", name: "Capture", duration: 0, playbackUrl: null, thumbnailUrl: null }]);
  });

  test("does not request Lapse for invalid Hackatime ids or empty project keys", async () => {
    const { fetchImpl, calls } = fakeFetch({ ok: true, data: { timelapses: [] } });

    expect(await fetchLapsesForHackatimeProject("slack-user", "board", { fetch: fetchImpl })).toEqual([]);
    expect(await fetchLapsesForHackatimeProject("12345", "  ", { fetch: fetchImpl })).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  test("returns an empty list and logs a fixed code without logging the thrown error", async () => {
    const fetchImpl = (async () => {
      throw new Error("private-token-must-not-be-logged");
    }) as unknown as typeof fetch;
    const originalError = console.error;
    const logs: string[] = [];
    console.error = (...args) => logs.push(args.map(String).join(" "));

    try {
      expect(await fetchLapsesForHackatimeProject("12345", "board", { fetch: fetchImpl })).toEqual([]);
    } finally {
      console.error = originalError;
    }

    expect(logs.join(" ")).toContain("network");
    expect(logs.join(" ")).not.toContain("private-token-must-not-be-logged");
  });

  test("returns an empty list when the API response is not successful", async () => {
    const { fetchImpl } = fakeFetch({ error: "private response body" }, 503);
    const originalError = console.error;
    console.error = () => {};
    try {
      expect(await fetchLapsesForHackatimeProject("12345", "board", { fetch: fetchImpl })).toEqual([]);
    } finally {
      console.error = originalError;
    }
  });

  test("aborts a request that does not answer before the short timeout", async () => {
    const fetchImpl = ((_: string | URL | Request, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })) as unknown as typeof fetch;
    const originalError = console.error;
    console.error = () => {};
    try {
      expect(await fetchLapsesForHackatimeProject("12345", "board", { fetch: fetchImpl, env: {}, timeoutMs: 5 })).toEqual([]);
    } finally {
      console.error = originalError;
    }
  });
});
