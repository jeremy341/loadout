import { describe, expect, test } from "bun:test";

import {
  checkGitRepo,
  checkLiveLink,
  checkShipLinks,
  isBlockedIp,
  looksLikeGitAdvertisement,
  pinnedLookup,
  publicHttpsUrl,
  type LinkCheckDeps,
  type Lookup,
  type TransportRequest,
  type TransportResponse,
} from "./link-check";

// No network: names resolve from a table and requests are answered by a function.
const PUBLIC = "93.184.216.34";
const CANARY = "https://canary.example.com/";

const coded = (code: string) => Object.assign(new Error(code), { code });

type Answer = Partial<TransportResponse> | Error;

function world(answer: (url: URL, request: TransportRequest) => Answer, addresses: Record<string, string> = {}) {
  const seen: { url: string; method: string; headers: Record<string, string> }[] = [];
  const lookup: Lookup = async (host) => [{ address: addresses[host] ?? PUBLIC, family: (addresses[host] ?? "").includes(":") ? 6 : 4 }];
  const deps: LinkCheckDeps = {
    lookup,
    canaryUrl: CANARY,
    transport: async (url, request) => {
      seen.push({ url: url.toString(), method: request.method, headers: request.headers });
      const result = answer(url, request);
      if (result instanceof Error) throw result;
      return { status: 200, location: null, contentType: null, body: "", setCookies: [], ...result };
    },
  };
  return { deps, seen };
}

const redirect = (location: string): Answer => ({ status: 302, location });

describe("isBlockedIp", () => {
  test("refuses private, loopback, link-local, metadata and reserved addresses", () => {
    for (const ip of [
      "0.0.0.0", "10.1.2.3", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.168.1.1", "100.100.100.200",
      "168.63.129.16", "224.0.0.1", "255.255.255.255", "::", "::1", "fc00::1", "fd00:ec2::254", "fe80::1%eth0", "ff02::1",
      "::ffff:127.0.0.1", "::ffff:a9fe:a9fe", "::127.0.0.1", "64:ff9b::10.0.0.1", "2002:7f00:1::", "2001::1", "2001:db8::1", "not-an-ip",
    ]) {
      expect([ip, isBlockedIp(ip)]).toEqual([ip, true]);
    }
  });

  test("allows public addresses", () => {
    for (const ip of [PUBLIC, "8.8.8.8", "172.32.0.1", "2606:4700::6810:84e5", "::ffff:8.8.8.8"]) {
      expect([ip, isBlockedIp(ip)]).toEqual([ip, false]);
    }
  });
});

describe("publicHttpsUrl", () => {
  test("takes long public https addresses only", () => {
    expect(publicHttpsUrl(`https://example.com/?t=${"a".repeat(1000)}`)).not.toBeNull();
    for (const url of [
      "http://example.com/", "file:///etc/passwd", "https://localhost/", "https://127.0.0.1/", "https://2130706433/", "https://[::1]/",
      "https://user:pass@example.com/", "https://example.com:8443/", "https://metadata.google.internal/", "https://127.0.0.1.nip.io/",
    ]) {
      expect([url, publicHttpsUrl(url)]).toEqual([url, null]);
    }
  });
});

describe("pinnedLookup", () => {
  const run = (address: string) =>
    new Promise<{ code: string | undefined; address: unknown }>((resolve) => {
      pinnedLookup(async () => [{ address, family: 4 }], 1000)("example.com", {}, (error, found) => resolve({ code: error?.code, address: found }));
    });

  test("hands the connection a public address and refuses a private one", async () => {
    expect(await run(PUBLIC)).toEqual({ code: undefined, address: PUBLIC });
    expect((await run("10.0.0.1")).code).toBe("EBLOCKEDHOST");
  });
});

describe("checkLiveLink", () => {
  test("2xx, 401 and 403 are alive; 404 is dead; 429 and server errors say nothing", async () => {
    const verdict = async (status: number) => (await checkLiveLink("https://example.com/", world(() => ({ status })).deps)).verdict;
    for (const status of [200, 204, 401, 403]) expect(await verdict(status)).toBe("ok");
    for (const status of [404, 410]) expect(await verdict(status)).toBe("dead");
    for (const status of [500, 502, 503]) expect(await verdict(status)).toBe("unknown");
    expect(await verdict(429)).toBe("unknown");
  });

  test("tries GET when HEAD is not allowed", async () => {
    const { deps, seen } = world((_url, request) => ({ status: request.method === "HEAD" ? 405 : 200 }));
    expect((await checkLiveLink("https://example.com/", deps)).verdict).toBe("ok");
    expect(seen.map((r) => r.method)).toEqual(["HEAD", "GET"]);
  });

  test("never requests a name that resolves to a private address", async () => {
    const { deps, seen } = world(() => ({}), { "sneaky.example.com": "169.254.169.254" });
    expect((await checkLiveLink("https://sneaky.example.com/", deps)).verdict).toBe("blocked");
    expect(seen).toEqual([]);
  });

  test("checks every redirect hop", async () => {
    for (const target of ["https://inside.example.com/", "http://example.org/", "https://127.0.0.1/latest/meta-data", "https://[::1]/"]) {
      const { deps, seen } = world((url) => (url.hostname === "example.com" ? redirect(target) : {}), { "inside.example.com": "192.168.0.5" });
      expect([target, (await checkLiveLink("https://example.com/", deps)).verdict]).toEqual([target, "blocked"]);
      expect(seen.length).toBe(1);
    }
  });

  test("a rebinding caught at connect time is blocked", async () => {
    const { deps } = world(() => coded("EBLOCKEDHOST"));
    expect((await checkLiveLink("https://example.com/", deps)).verdict).toBe("blocked");
  });

  test("follows redirects and replays cookies to the same host only", async () => {
    const { deps, seen } = world((url) => {
      if (url.pathname === "/") return { status: 302, location: "https://auth.example.org/in", setCookies: ["a=1; Path=/"] };
      if (url.pathname === "/in") return redirect("https://example.com/done");
      return {};
    });
    expect((await checkLiveLink("https://example.com/", deps)).verdict).toBe("ok");
    expect(seen.map((r) => r.headers.cookie ?? "")).toEqual(["", "", "a=1"]);
  });

  test("stops at the hop limit", async () => {
    const { deps, seen } = world(() => redirect("/again"));
    expect((await checkLiveLink("https://example.com/", deps)).verdict).toBe("dead");
    expect(seen.length).toBe(8);
  });

  test("retries a failed request once", async () => {
    let calls = 0;
    const { deps } = world(() => (++calls === 1 ? coded("ECONNRESET") : {}));
    expect((await checkLiveLink("https://example.com/", deps)).verdict).toBe("ok");
  });

  test("a failing host is dead when the canary answers, unknown when it does not", async () => {
    const down = world((url) => (url.toString() === CANARY ? {} : coded("ECONNREFUSED")));
    expect((await checkLiveLink("https://example.com/", down.deps)).verdict).toBe("dead");
    const offline = world(() => coded("ECONNREFUSED"));
    expect((await checkLiveLink("https://example.com/", offline.deps)).verdict).toBe("unknown");
    const noRoute = world((url) => (url.toString() === CANARY ? {} : coded("ENETUNREACH")));
    expect((await checkLiveLink("https://example.com/", noRoute.deps)).verdict).toBe("unknown");
  });

  test("tells a missing name from a broken resolver", async () => {
    const failing = (code: string): LinkCheckDeps => ({
      ...world(() => ({})).deps,
      lookup: async (host) => {
        if (host === "canary.example.com") return [{ address: PUBLIC, family: 4 }];
        throw coded(code);
      },
    });
    expect((await checkLiveLink("https://example.com/", failing("ENOTFOUND"))).verdict).toBe("dead");
    expect((await checkLiveLink("https://example.com/", failing("EAI_AGAIN"))).verdict).toBe("unknown");
  });

  test("gives up on a name lookup that hangs", async () => {
    const deps: LinkCheckDeps = { ...world(() => ({})).deps, lookup: () => new Promise(() => {}), timeoutMs: 10 };
    expect((await checkLiveLink("https://example.com/", deps)).verdict).toBe("unknown");
  });

  test("hosts that refuse bots pass on a public address alone", async () => {
    const { deps, seen } = world(() => ({ status: 500 }));
    expect((await checkLiveLink("https://www.roblox.com/games/1", deps)).verdict).toBe("ok");
    expect(seen).toEqual([]);
  });
});

describe("checkGitRepo", () => {
  test("known forges need an owner and a repository, with no request", async () => {
    const { deps, seen } = world(() => ({}));
    expect((await checkGitRepo("https://github.com/a/b", deps)).verdict).toBe("ok");
    expect((await checkGitRepo("https://codeberg.org/a", deps)).verdict).toBe("not-git");
    expect(seen).toEqual([]);
  });

  test("another host passes when it serves Git", async () => {
    const { deps, seen } = world(() => ({ contentType: "text/plain", body: "001e# service=git-upload-pack\n" }));
    expect((await checkGitRepo("https://git.example.com/me/thing/?tab=1#x", deps)).verdict).toBe("ok");
    expect(seen[0].url).toBe("https://git.example.com/me/thing/info/refs?service=git-upload-pack");
    expect(seen[0].method).toBe("GET");
  });

  test("an ordinary web page is not a repository", async () => {
    expect((await checkGitRepo("https://example.com/post", world(() => ({ body: "<!doctype html>" })).deps)).verdict).toBe("not-git");
    expect((await checkGitRepo("https://example.com/post", world(() => ({ status: 404 })).deps)).verdict).toBe("not-git");
    expect((await checkGitRepo("https://example.com/post", world(() => ({ status: 503 })).deps)).verdict).toBe("unknown");
  });

  test("a redirect inward is blocked", async () => {
    const { deps } = world(() => redirect("https://169.254.169.254/"));
    expect((await checkGitRepo("https://git.example.com/me/thing", deps)).verdict).toBe("blocked");
  });

  test("advertisement shapes", () => {
    expect(looksLikeGitAdvertisement("application/x-git-upload-pack-advertisement", "")).toBe(true);
    expect(looksLikeGitAdvertisement("text/plain", `${"9".repeat(40)}\trefs/heads/main`)).toBe(true);
    expect(looksLikeGitAdvertisement("text/html", "<html>")).toBe(false);
  });
});

describe("checkShipLinks", () => {
  test("a repository has to be Git and to answer", async () => {
    const { deps } = world((url) => ({ status: url.hostname === "github.com" ? 404 : 200 }));
    const result = await checkShipLinks({ repoUrl: "https://github.com/a/gone", demoUrl: "https://example.com/" }, deps);
    expect(result.repo?.verdict).toBe("dead");
    expect(result.demo?.verdict).toBe("ok");
  });

  test("empty addresses are not checked", async () => {
    expect(await checkShipLinks({ repoUrl: null, demoUrl: " " }, world(() => ({})).deps)).toEqual({ repo: null, demo: null });
  });
});
