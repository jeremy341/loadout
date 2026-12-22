import { describe, expect, test } from "bun:test";
import { checkLapseUrl, MAX_LAPSE_URL_LENGTH, parseLapseHosts, validateLapseUrl } from "./lapse";
import { countLapseRecordings, fetchLapseRecordingsForProject } from "./lapse-server";

function enabledHackatimeEnv() {
  return {
    HACKATIME_LINK_ENABLED: "on",
    HACKATIME_OAUTH_CLIENT_ID: "test-client",
    HACKATIME_OAUTH_CLIENT_SECRET: "test-secret",
    HACKATIME_OAUTH_AUTHORIZE_URL: "https://hackatime.example.test/oauth/authorize",
    HACKATIME_OAUTH_TOKEN_URL: "https://hackatime.example.test/oauth/token",
    HACKATIME_OAUTH_USERINFO_URL: "https://hackatime.example.test/api/user",
    HACKATIME_OAUTH_REDIRECT_URI: "https://loadout.example.test/api/auth/hackatime/callback",
    HACKATIME_OAUTH_USER_ID_FIELD: "data.id",
    HACKATIME_OAUTH_SCOPES: "read",
    HACKATIME_OAUTH_PKCE: "off",
    LOADOUT_PII_KEY: "a".repeat(64),
    LOADOUT_LAPSE_API_BASE: "https://api.example.test",
  } as unknown as NodeJS.ProcessEnv;
}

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

describe("countLapseRecordings", () => {
  test("counts valid pasted links when the Hackatime connection is not live", async () => {
    let fetchCalled = false;
    const fetchImpl = (async () => {
      fetchCalled = true;
      return Response.json({ ok: true, data: { timelapses: [] } });
    }) as unknown as typeof fetch;

    expect(await countLapseRecordings({ id: "p1" }, {
      env: {} as NodeJS.ProcessEnv,
      fetch: fetchImpl,
      readJournalUrls: async () => ["https://lapse.hackclub.com/timelapse/fallback", "javascript:alert(1)"],
      readLinkedProjects: async () => [{ hackatimeUserId: "12345", projectKey: "board" }],
    })).toBe(1);
    expect(fetchCalled).toBe(false);
  });

  test("returns undefined when neither a live mapping nor a valid pasted link is known", async () => {
    const fetchImpl = (async () => Response.json({ ok: true, data: { timelapses: [] } })) as unknown as typeof fetch;

    expect(await countLapseRecordings({ id: "p1" }, {
      env: {} as NodeJS.ProcessEnv,
      fetch: fetchImpl,
      readJournalUrls: async () => [""],
      readLinkedProjects: async () => [{ hackatimeUserId: "12345", projectKey: "board" }],
    })).toBeUndefined();
  });

  test("a failed Lapse lookup is unknown, not zero", async () => {
    const originalError = console.error;
    console.error = () => {};
    try {
      const failing = (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch;
      const deps = {
        env: enabledHackatimeEnv(),
        fetch: failing,
        readLinkedProjects: async () => [{ hackatimeUserId: "12345", projectKey: "board" }],
      };
      expect(await countLapseRecordings({ id: "p1" }, { ...deps, readJournalUrls: async () => [] })).toBeUndefined();
      expect(await countLapseRecordings({ id: "p1" }, { ...deps, readJournalUrls: async () => ["https://lapse.hackclub.com/timelapse/fallback"] })).toBe(1);
    } finally {
      console.error = originalError;
    }
  });

  test("does not request Lapse when Hackatime is enabled but no live project mapping exists", async () => {
    let fetchCalled = false;
    const fetchImpl = (async () => {
      fetchCalled = true;
      return Response.json({ ok: true, data: { timelapses: [] } });
    }) as unknown as typeof fetch;

    const lookup = await fetchLapseRecordingsForProject({ id: "p1" }, {
      env: enabledHackatimeEnv(),
      fetch: fetchImpl,
      readLinkedProjects: async () => [],
    });

    expect(lookup).toEqual({ known: false, recordings: [] });
    expect(fetchCalled).toBe(false);
  });

  test("adds automatic Lapse results to valid journal fallback links for a live mapping", async () => {
    const fetchImpl = (async () => Response.json({
      ok: true,
      data: {
        timelapses: [
          { id: "auto-1", name: "Board", duration: 60, playbackUrl: "https://media.example.test/board.mp4", thumbnailUrl: null },
          { id: "auto-2", name: "Board test", duration: 90, playbackUrl: null, thumbnailUrl: null },
        ],
      },
    })) as unknown as typeof fetch;

    expect(await countLapseRecordings({ id: "p1" }, {
      env: enabledHackatimeEnv(),
      fetch: fetchImpl,
      readJournalUrls: async () => ["https://lapse.hackclub.com/timelapse/fallback", "https://media.example.test/board.mp4"],
      readLinkedProjects: async () => [{ hackatimeUserId: "12345", projectKey: "board" }],
    })).toBe(3);
  });
});
