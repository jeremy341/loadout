// Fetches the README for the README gate (Pixl precheck/readmeLength.ts and precheck/rules.ts, adopted). Only GitHub
// addresses are read, as Pixl does: other hosts vary and following arbitrary URLs risks SSRF. The text it returns feeds
// checkReadme in readme.ts. Returns null only for a transient failure (the gate then waits and never blocks). Returns "" when
// the repo has no README or when the source cannot be read for a permanent reason, so the gate fails closed instead of leaving
// a non-blocking "waiting" item that would let a project ship with no README check at all.

const SEGMENT = /^[A-Za-z0-9._-]+$/;
const TIMEOUT_MS = 5000;

export type GithubRepo = { owner: string; repo: string };

// Failures that can clear on their own: the caller may retry later, so the README item keeps waiting. Denied or malformed
// requests (401, 403, 4xx other than timeout/rate limit) are permanent and must fail closed.
function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export function parseGithubRepo(url: string | null | undefined): GithubRepo | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return null;
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  if (!SEGMENT.test(owner) || !SEGMENT.test(repo)) return null;
  return { owner, repo };
}

const README_CACHE_MS = 10 * 60 * 1000;
const README_CACHE_MAX = 500;
const readmeCache = new Map<string, { text: string; expires: number }>();
const repoFilesCache = new Map<string, { files: string[]; expires: number }>();

// A page that only shows the ship check may ask to remember a failed read for a minute, so each view does not wait out GitHub's
// timeout again. The submit action never asks, so it always tries for itself.
export type ReadOptions = { rememberFailure?: boolean };
const FAILURE_MS = 60 * 1000;
const readmeFailures = new Map<string, number>();
const repoFilesFailures = new Map<string, number>();

const failedLately = (failures: Map<string, number>, key: string): boolean => (failures.get(key) ?? 0) > Date.now();

function noteRead(failures: Map<string, number>, key: string, failed: boolean): void {
  failures.delete(key);
  if (!failed) return;
  if (failures.size >= README_CACHE_MAX) {
    const oldest = failures.keys().next().value;
    if (oldest !== undefined) failures.delete(oldest);
  }
  failures.set(key, Date.now() + FAILURE_MS);
}

// One GitHub API call. LOADOUT_GITHUB_TOKEN raises the limit from 60 calls an hour. It only ever goes to api.github.com. A 401 with a
// token is about the token (expired or revoked), not the repository: read it as a visitor instead.
async function githubGet(path: string, accept: string, agent: string, fetchImpl: typeof fetch): Promise<Response> {
  const read = (token: string | undefined) =>
    fetchImpl(`https://api.github.com/repos/${path}`, {
      headers: { Accept: accept, "User-Agent": agent, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
  const token = process.env.LOADOUT_GITHUB_TOKEN?.trim();
  const response = await read(token);
  return response.status === 401 && token ? read(undefined) : response;
}

// A complete repository tree is needed before a missing hardware file can block. Truncated or unreadable trees wait instead.
// It uses the same GitHub-only allowlist, token and five-second timeout as the README fetch.
export async function fetchGithubRepoFiles(
  repoUrl: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
  { rememberFailure = false }: ReadOptions = {},
): Promise<string[] | null> {
  const repo = parseGithubRepo(repoUrl);
  if (!repo) return null;

  const cacheable = fetchImpl === fetch;
  const key = `${repo.owner}/${repo.repo}`.toLowerCase();
  if (cacheable) {
    const hit = repoFilesCache.get(key);
    if (hit && hit.expires > Date.now()) return [...hit.files];
    if (rememberFailure && failedLately(repoFilesFailures, key)) return null;
  }

  const files = await readRepoFiles(repo, fetchImpl);
  if (cacheable) noteRead(repoFilesFailures, key, files === null);
  if (cacheable && files !== null) {
    if (repoFilesCache.size >= README_CACHE_MAX) {
      const oldest = repoFilesCache.keys().next().value;
      if (oldest !== undefined) repoFilesCache.delete(oldest);
    }
    repoFilesCache.set(key, { files, expires: Date.now() + README_CACHE_MS });
  }
  return files === null ? null : [...files];
}

async function readRepoFiles(repo: GithubRepo, fetchImpl: typeof fetch): Promise<string[] | null> {
  try {
    const response = await githubGet(`${repo.owner}/${repo.repo}/git/trees/HEAD?recursive=1`, "application/vnd.github+json", "loadout-repo-file-check", fetchImpl);
    if (!response.ok) return null;
    const data = await response.json() as { tree?: unknown; truncated?: unknown };
    if (data.truncated !== false || !Array.isArray(data.tree)) return null;

    const files: string[] = [];
    for (const entry of data.tree) {
      if (typeof entry !== "object" || entry === null) return null;
      const path = (entry as { path?: unknown }).path;
      const type = (entry as { type?: unknown }).type;
      if (typeof path !== "string" || typeof type !== "string") return null;
      if (type === "blob") files.push(path);
    }
    return files;
  } catch {
    return null;
  }
}

// Forget the README read for one repository, so the review desk's "Re-run the evidence" reads it again.
export function forgetGithubReadme(url: string | null | undefined): void {
  const repo = parseGithubRepo(url);
  if (!repo) return;
  const key = `${repo.owner}/${repo.repo}`.toLowerCase();
  readmeCache.delete(key);
  readmeFailures.delete(key);
}

// Successful answers (a README, or "" for none) are kept for ten minutes, so a reload or a test run does not spend the
// unauthenticated GitHub allowance (60 calls an hour) again. A transient failure (null) is only remembered for a
// caller that asks (ReadOptions). Only the default fetch is cached; injected fetchers always run.
export async function fetchGithubReadme(
  repoUrl: string | null | undefined,
  fetchImpl: typeof fetch = fetch,
  { rememberFailure = false }: ReadOptions = {},
): Promise<string | null> {
  const repo = parseGithubRepo(repoUrl);
  // A source that is not a recognizable GitHub repo has no README we can check. Fail closed rather than wait forever.
  if (!repo) return "";
  const cacheable = fetchImpl === fetch;
  const key = `${repo.owner}/${repo.repo}`.toLowerCase();
  if (cacheable) {
    const hit = readmeCache.get(key);
    if (hit && hit.expires > Date.now()) return hit.text;
    if (rememberFailure && failedLately(readmeFailures, key)) return null;
  }
  const text = await readFromGithub(repo, fetchImpl);
  if (cacheable) noteRead(readmeFailures, key, text === null);
  if (cacheable && text !== null) {
    if (readmeCache.size >= README_CACHE_MAX) {
      const oldest = readmeCache.keys().next().value;
      if (oldest !== undefined) readmeCache.delete(oldest);
    }
    readmeCache.set(key, { text, expires: Date.now() + README_CACHE_MS });
  }
  return text;
}

async function readFromGithub(repo: GithubRepo, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    // The readme endpoint returns the default branch's README in raw form, whatever its file name.
    const response = await githubGet(`${repo.owner}/${repo.repo}/readme`, "application/vnd.github.raw", "loadout-readme-check", fetchImpl);
    if (response.status === 404) return "";
    // GitHub answers 403 with an exhausted rate limit; that is temporary, not a missing README.
    const rateLimited = response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0";
    if (!response.ok) return isTransientStatus(response.status) || rateLimited ? null : "";
    return await response.text();
  } catch {
    // Network errors and timeouts are transient: keep waiting.
    return null;
  }
}
