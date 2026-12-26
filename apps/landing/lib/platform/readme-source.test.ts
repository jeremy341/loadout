import { describe, expect, it } from "bun:test";
import { fetchGithubReadme, fetchGithubRepoFiles, parseGithubRepo } from "./readme-source";

describe("parseGithubRepo (Pixl: only GitHub addresses are read)", () => {
  it("reads owner and repo from a GitHub address, with or without .git", () => {
    expect(parseGithubRepo("https://github.com/acme/widget")).toEqual({ owner: "acme", repo: "widget" });
    expect(parseGithubRepo("https://www.github.com/acme/widget.git")).toEqual({ owner: "acme", repo: "widget" });
  });
  it("refuses other hosts, other schemes and bad names", () => {
    expect(parseGithubRepo("https://gitlab.com/acme/widget")).toBeNull();
    expect(parseGithubRepo("ftp://github.com/acme/widget")).toBeNull();
    expect(parseGithubRepo("https://github.com/acme")).toBeNull();
    expect(parseGithubRepo("https://github.com/ac me/widget")).toBeNull();
    expect(parseGithubRepo(null)).toBeNull();
  });
});

describe("fetchGithubRepoFiles", () => {
  it("returns only repository file paths from a complete GitHub tree without sending credentials", async () => {
    const requests: { url: string; init?: RequestInit }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      requests.push({ url, init });
      return Response.json({ truncated: false, tree: [
        { path: "README.md", type: "blob" },
        { path: "models", type: "tree" },
        { path: "models/case.step", type: "blob" },
      ] });
    }) as unknown as typeof fetch;
    expect(await fetchGithubRepoFiles("https://github.com/acme/widget", fake)).toEqual(["README.md", "models/case.step"]);
    expect(requests[0]?.url).toBe("https://api.github.com/repos/acme/widget/git/trees/HEAD?recursive=1");
    expect(new Headers(requests[0]?.init?.headers).has("authorization")).toBe(false);
    expect(requests[0]?.init?.redirect).toBe("error");
    expect(requests[0]?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns unavailable for untrusted hosts, failed reads, malformed trees and truncated results", async () => {
    let called = false;
    const unused = (async () => { called = true; return Response.json({ tree: [] }); }) as unknown as typeof fetch;
    expect(await fetchGithubRepoFiles("https://gitlab.com/acme/widget", unused)).toBeNull();
    expect(called).toBe(false);
    const denied = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    expect(await fetchGithubRepoFiles("https://github.com/acme/widget", denied)).toBeNull();
    const truncated = (async () => Response.json({ truncated: true, tree: [] })) as unknown as typeof fetch;
    expect(await fetchGithubRepoFiles("https://github.com/acme/widget", truncated)).toBeNull();
    const malformed = (async () => new Response("not json", { status: 200 })) as unknown as typeof fetch;
    expect(await fetchGithubRepoFiles("https://github.com/acme/widget", malformed)).toBeNull();
  });
});

describe("fetchGithubReadme", () => {
  it("returns the README text from the readme endpoint", async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      return new Response("# Widget\n\nWords.", { status: 200 });
    }) as unknown as typeof fetch;
    expect(await fetchGithubReadme("https://github.com/acme/widget", fake)).toBe("# Widget\n\nWords.");
    expect(calls).toEqual(["https://api.github.com/repos/acme/widget/readme"]);
  });
  it("says the repo has no README on 404, and null only when the failure is transient", async () => {
    const missing = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    expect(await fetchGithubReadme("https://github.com/acme/widget", missing)).toBe("");
    for (const status of [503, 408, 429]) {
      const down = (async () => new Response("", { status })) as unknown as typeof fetch;
      expect(await fetchGithubReadme("https://github.com/acme/widget", down)).toBeNull();
    }
    const broken = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    expect(await fetchGithubReadme("https://github.com/acme/widget", broken)).toBeNull();
  });
  it("fails closed on a permanent fetch failure instead of waiting", async () => {
    for (const status of [401, 403, 422]) {
      const denied = (async () => new Response("", { status })) as unknown as typeof fetch;
      expect(await fetchGithubReadme("https://github.com/acme/widget", denied)).toBe("");
    }
  });
  // GitHub answers 401 for every repository when the server's own token has expired: the README must still be read.
  it("reads without the token when GitHub rejects the token itself", async () => {
    const previous = process.env.LOADOUT_GITHUB_TOKEN;
    process.env.LOADOUT_GITHUB_TOKEN = "expired";
    try {
      const sent: (string | undefined)[] = [];
      const fake = (async (_url: string, init?: RequestInit) => {
        const token = (init?.headers as Record<string, string>).Authorization;
        sent.push(token);
        return token ? new Response("", { status: 401 }) : new Response("# Widget", { status: 200 });
      }) as unknown as typeof fetch;
      expect(await fetchGithubReadme("https://github.com/acme/widget", fake)).toBe("# Widget");
      expect(sent).toEqual(["Bearer expired", undefined]);
    } finally {
      if (previous === undefined) delete process.env.LOADOUT_GITHUB_TOKEN;
      else process.env.LOADOUT_GITHUB_TOKEN = previous;
    }
  });
  it("fails closed for a non-GitHub address without calling out", async () => {
    let called = false;
    const fake = (async () => { called = true; return new Response("x"); }) as unknown as typeof fetch;
    expect(await fetchGithubReadme("https://gitlab.com/acme/widget", fake)).toBe("");
    expect(called).toBe(false);
  });
});
