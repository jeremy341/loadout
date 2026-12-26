// A repository's commits, one commit's diff and the README, for the review desk. A sample ship (development only) answers from its
// fixture (lib/platform/review.ts). A real ship on GitHub is read from the GitHub API, ported from Pixl's
// apps/internal-dashboard/lib/commits.ts (MIT): fetchGithub, ghFetch, fetchCommitDiff and the AI-signature check. LOADOUT reads GitHub
// only, the same host the README gate and the pre-check read (lib/platform/readme-source.ts): a request never goes to a host the builder
// typed, so there is nothing to forge. LOADOUT_GITHUB_TOKEN raises the limit from 60 calls an hour and only ever goes to api.github.com.
import { REVIEW_SHIPS, type ReviewShip } from "@/lib/platform/review";
import { fetchGithubReadme, forgetGithubReadme, parseGithubRepo } from "@/lib/platform/readme-source";
import { MAX_LOADED_COMMITS } from "./commitSearch";
import { reviewerSamplesOn } from "./reviewerSamples";

export type GitProvider = "github" | "forgejo" | "gitlab";

export interface Commit {
  sha: string;
  message: string;
  author: string;
  date: string;
  /** When the commit was written to the branch. A rebase or a backdated commit keeps an old `date` but not this. */
  committedAt?: string;
  /** Committed after the ship under review was submitted. Set by commitEvidence.ts. */
  afterSubmit?: boolean;
  url: string;
  tracked?: number;
  /** Why there is no tracked time, in a few words. Set by commitEvidence.ts. */
  trackedNote?: string;
  additions?: number;
  deletions?: number;
  ai?: boolean;
  /** Names from the commit's Co-authored-by trailers: people, or a tool such as an AI agent, that the author field hides. */
  coAuthors?: string[];
}

export interface CommitResult {
  repo: string | null;
  commits: Commit[];
  error: string | null;
  /** The host's own message, when it refused for a reason worth reading verbatim. */
  detail?: string;
  provider?: GitProvider;
  host?: string;
  /** Whether the host indicates additional commits exist past this page. */
  hasMore?: boolean;
  /** Commits on the default branch, when there is more than one page of them and GitHub said how many. */
  total?: number;
}

export interface RepoRef {
  provider: GitProvider | null;
  host: string;
  path: string;
}

export function parseRepoRef(url: string | null | undefined): RepoRef | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
    if (!path) return null;
    return { provider: null, host: parsed.host.toLowerCase(), path };
  } catch {
    return null;
  }
}

const normal = (value: string | null | undefined): string =>
  (value ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\.git$/, "").replace(/\/+$/, "");

function shipForRepo(repoUrl: string | null, env: NodeJS.ProcessEnv): ReviewShip | null {
  if (!reviewerSamplesOn(env)) return null;
  const key = normal(repoUrl);
  if (!key) return null;
  return REVIEW_SHIPS.find((ship) => normal(ship.source) === key) ?? null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function dateFor(day: string, index: number): string {
  const match = /^(\d{1,2}) ([A-Za-z]{3})/.exec(day);
  const month = match ? Math.max(0, MONTHS.indexOf(match[2].toLowerCase())) : 0;
  const date = match ? Number(match[1]) : 1;
  const now = Date.now();
  const year = new Date(now).getUTCFullYear();
  let at = Date.UTC(year, month, date, 9 + (index % 9), 12);
  if (at > now) at = Date.UTC(year - 1, month, date, 9 + (index % 9), 12);
  return new Date(at).toISOString();
}

// A sample sha is short; the rest is filled with hex digits drawn from it, so the full address looks like one.
function fullSha(short: string): string {
  let out = short;
  let seed = 0;
  for (const ch of short) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  while (out.length < 40) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out += (seed >>> 28).toString(16);
  }
  return out;
}

// ---- GitHub (real ships) ----

// Pixl's signature check: tools that sign their commits (co-author trailers, bot authors, "generated with" footers). Absence proves
// nothing; it only catches tools that announce themselves.
const AI_MESSAGE_RX =
  /co-authored-by:.*(claude|copilot|chatgpt|gpt|cursor|devin|aider|codex|gemini|jules|windsurf)|generated with \[?(claude|chatgpt|cursor|copilot|aider|codex)|🤖 generated/i;
const AI_AUTHOR_RX = /(^|\b)(claude|copilot|devin-ai|cursor-?agent|aider|codex|jules|chatgpt)(\b|\[bot\])|noreply@anthropic\.com|bot@openai\.com/i;

export function looksAiAuthored(fullMessage: string, author: string, email: string): boolean {
  return AI_MESSAGE_RX.test(fullMessage) || AI_AUTHOR_RX.test(author) || AI_AUTHOR_RX.test(email);
}

// The names in a message's Co-authored-by trailers, without their e-mail addresses (they stay off the desk).
export function coAuthorsOf(fullMessage: string): string[] {
  const names = [...fullMessage.matchAll(/^co-authored-by:\s*([^<\n]+?)\s*(?:<[^>\n]*>)?\s*$/gim)].map((match) => match[1].trim().slice(0, 80));
  return [...new Set(names.filter(Boolean))].slice(0, 10);
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
type GithubOptions = { fetch?: FetchLike; env?: NodeJS.ProcessEnv };

const isRateLimit = (r: Response): boolean => r.status === 429 || (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0");

// Pixl's ghFetch: an organization can refuse a long-lived token on its own public repos, so a 403 that is not a rate limit is tried
// once more without the token.
async function ghFetch(url: string, options: GithubOptions, accept = "application/vnd.github+json"): Promise<Response> {
  const send = options.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const init: RequestInit = { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) };
  const headers = { Accept: accept, "User-Agent": "loadout-review-desk" };
  const token = (options.env ?? process.env).LOADOUT_GITHUB_TOKEN?.trim();
  if (!token) return send(url, { ...init, headers });
  const authed = await send(url, { ...init, headers: { ...headers, Authorization: `Bearer ${token}` } });
  if (authed.status !== 403 || isRateLimit(authed)) return authed;
  return send(url, { ...init, headers });
}

type GithubCommitJson = {
  sha?: string;
  html_url?: string;
  author?: { login?: string } | null;
  commit?: { message?: string; author?: { name?: string; email?: string; date?: string }; committer?: { date?: string } };
};

function mapGithubCommit(c: GithubCommitJson): Commit {
  const fullMessage = String(c.commit?.message ?? "");
  const author = String(c.author?.login ?? c.commit?.author?.name ?? "?");
  const email = String(c.commit?.author?.email ?? "");
  const coAuthors = coAuthorsOf(fullMessage);
  return {
    sha: String(c.sha ?? ""),
    message: fullMessage.split("\n")[0].slice(0, 200),
    author,
    date: String(c.commit?.author?.date ?? ""),
    committedAt: String(c.commit?.committer?.date ?? ""),
    url: String(c.html_url ?? ""),
    ai: looksAiAuthored(fullMessage, author, email) || undefined,
    ...(coAuthors.length > 0 ? { coAuthors } : {}),
  };
}

const CACHE_MS = 5 * 60 * 1000;
const CACHE_MAX = 300;
const commitsCache = new Map<string, { result: CommitResult; at: number }>();
const remember = <T>(cache: Map<string, { result: T; at: number }>, key: string, result: T): void => {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { result, at: Date.now() });
};

// Forget what was read for one repository, so "Re-run the evidence" reads it again.
export function forgetRepo(repoUrl: string | null): void {
  const repo = parseGithubRepo(repoUrl);
  if (!repo) return;
  forgetGithubReadme(repoUrl);
  const prefix = `${repo.owner}/${repo.repo}`.toLowerCase();
  for (const key of [...commitsCache.keys()]) if (key.startsWith(`${prefix}#`)) commitsCache.delete(key);
}

// The list does not say how many commits there are. Asked for one a page, GitHub's "last" link carries that number.
async function countGithubCommits(path: string, options: GithubOptions): Promise<number | undefined> {
  try {
    const r = await ghFetch(`https://api.github.com/repos/${path}/commits?per_page=1`, options);
    const last = r.ok ? /[?&]page=(\d+)[^<>]*>;\s*rel="last"/.exec(r.headers.get("link") ?? "") : null;
    return last ? Number(last[1]) : undefined;
  } catch {
    return undefined;
  }
}

async function fetchGithubCommits(repoUrl: string, limit: number, page: number, options: GithubOptions): Promise<CommitResult> {
  const repo = parseGithubRepo(repoUrl)!;
  const path = `${repo.owner}/${repo.repo}`;
  const fail = (error: string, detail?: string): CommitResult => ({ repo: path, commits: [], error, detail, provider: "github", host: "github.com" });
  const perPage = Math.min(Math.max(1, limit), 100);
  // Nothing past the desk's cap is read, whatever page the request names.
  if ((page - 1) * perPage >= MAX_LOADED_COMMITS) return { repo: path, commits: [], error: null, provider: "github", host: "github.com", hasMore: false };
  const key = `${path.toLowerCase()}#${perPage}@${page}`;
  const hit = options.fetch ? undefined : commitsCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...hit.result, commits: hit.result.commits.map((c) => ({ ...c })) };
  try {
    const r = await ghFetch(`https://api.github.com/repos/${path}/commits?per_page=${perPage}${page > 1 ? `&page=${page}` : ""}`, options);
    if (r.status === 404) return fail("not_found");
    if (isRateLimit(r)) return fail("rate_limited");
    if (r.status === 403) return fail("forbidden");
    if (!r.ok) return fail(`http_${r.status}`);
    const json = (await r.json()) as unknown;
    if (!Array.isArray(json)) return fail("fetch_failed");
    const commits = (json as GithubCommitJson[]).map(mapGithubCommit);
    const link = r.headers.get("link");
    const result: CommitResult = { repo: path, commits, error: null, provider: "github", host: "github.com", hasMore: link ? link.includes('rel="next"') : commits.length === perPage };
    if (page === 1 && result.hasMore) result.total = await countGithubCommits(path, options);
    if (!options.fetch) remember(commitsCache, key, result);
    return { ...result, commits: result.commits.map((c) => ({ ...c })) };
  } catch {
    return fail("fetch_failed");
  }
}

export const DEFAULT_COMMIT_LIMIT = 100;

export type CommitOptions = { env?: NodeJS.ProcessEnv; page?: number; fetch?: FetchLike };

export async function fetchCommits(
  repoUrl: string | null,
  limit = DEFAULT_COMMIT_LIMIT,
  options: CommitOptions = {},
): Promise<CommitResult> {
  const ref = parseRepoRef(repoUrl);
  const ship = shipForRepo(repoUrl, options.env ?? process.env);
  if (!ship && repoUrl && parseGithubRepo(repoUrl)) return fetchGithubCommits(repoUrl, limit, Math.max(1, options.page ?? 1), options);
  if (!ship || !ref) return { repo: ref?.path ?? null, commits: [], error: "unsupported", host: ref?.host };
  // The sample commits all arrive on the first page.
  if ((options.page ?? 1) > 1) return { repo: ref.path, commits: [], error: null, provider: "forgejo", host: ref.host, hasMore: false };
  const commits = ship.commits.map(
    (commit, index): Commit => ({
      sha: fullSha(commit.sha),
      message: commit.message,
      author: commit.author,
      date: dateFor(commit.day, index),
      url: `https://${ref.host}/${ref.path}/commit/${commit.sha}`,
      // Sample tracked time is visible only alongside the reviewer sample notice.
      tracked: commit.codedMinutes === null ? undefined : commit.codedMinutes * 60,
      additions: commit.additions,
      deletions: commit.deletions,
      ai: commit.ai,
    }),
  );
  return { repo: ref.path, commits, error: null, provider: "forgejo", host: ref.host, hasMore: false };
}
type CommitSize = { additions: number; deletions: number };
const sizeCache = new Map<string, { result: CommitSize; at: number }>();

// Lines added and removed for the newest commits of a GitHub repository, which the list endpoint leaves out (Pixl's
// attachCommitStats). Each commit is one request, so this only runs with LOADOUT_GITHUB_TOKEN set: without it, twenty requests a
// page would use up the hourly allowance the commit list itself needs. A commit never changes, so a size is read once.
export async function attachCommitStats(result: CommitResult, cap = 20, options: GithubOptions = {}): Promise<void> {
  if (result.provider !== "github" || !result.repo) return;
  if (!(options.env ?? process.env).LOADOUT_GITHUB_TOKEN?.trim()) return;
  const repo = result.repo;
  const queue = result.commits.slice(0, cap).filter((commit) => SHA_RX.test(commit.sha));
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let commit = queue.shift(); commit; commit = queue.shift()) {
        const key = `${repo}@${commit.sha}`.toLowerCase();
        let size = options.fetch ? undefined : sizeCache.get(key)?.result;
        if (!size) {
          try {
            const r = await ghFetch(`https://api.github.com/repos/${repo}/commits/${commit.sha}`, options);
            if (!r.ok) continue;
            const stats = ((await r.json()) as { stats?: { additions?: number; deletions?: number } }).stats;
            if (!stats) continue;
            size = { additions: Number(stats.additions) || 0, deletions: Number(stats.deletions) || 0 };
            if (!options.fetch) remember(sizeCache, key, size);
          } catch {
            continue;
          }
        }
        commit.additions = size.additions;
        commit.deletions = size.deletions;
      }
    }),
  );
}

export interface DiffFile {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string | null;
  truncated?: boolean;
}

export interface CommitDiff {
  files: DiffFile[];
  moreFiles: number;
  error: string | null;
}

const DIFF_FILE_CAP = 40;
const PATCH_CAP = 20_000;
const SHA_RX = /^[0-9a-f]{7,40}$/i;
const diffCache = new Map<string, { result: CommitDiff; at: number }>();

type GithubFileJson = { filename?: string; status?: string; additions?: number; deletions?: number; patch?: string };

// One commit's changed files, from GitHub for a real ship (Pixl's fetchCommitDiff). A commit never changes, so a good answer is kept
// for an hour; an error is not kept.
export async function fetchCommitDiff(repoUrl: string | null, sha: string, options: CommitOptions = {}): Promise<CommitDiff> {
  const repo = parseGithubRepo(repoUrl);
  if (!repo || !SHA_RX.test(sha) || shipForRepo(repoUrl, options.env ?? process.env)) return { files: [], moreFiles: 0, error: "unsupported" };
  const key = `${repo.owner}/${repo.repo}@${sha}`.toLowerCase();
  const hit = options.fetch ? undefined : diffCache.get(key);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.result;
  try {
    const r = await ghFetch(`https://api.github.com/repos/${repo.owner}/${repo.repo}/commits/${sha}`, options);
    if (isRateLimit(r)) return { files: [], moreFiles: 0, error: "rate_limited" };
    if (!r.ok) return { files: [], moreFiles: 0, error: r.status === 404 ? "not_found" : `http_${r.status}` };
    const json = (await r.json()) as { files?: GithubFileJson[] };
    const all = Array.isArray(json.files) ? json.files : [];
    const result: CommitDiff = {
      files: all.slice(0, DIFF_FILE_CAP).map((f) => {
        const patch = typeof f.patch === "string" && f.patch ? f.patch : null;
        return {
          path: String(f.filename ?? "?"),
          status: String(f.status ?? "modified"),
          additions: Number(f.additions) || 0,
          deletions: Number(f.deletions) || 0,
          patch: patch && patch.length > PATCH_CAP ? patch.slice(0, PATCH_CAP) : patch,
          ...(patch && patch.length > PATCH_CAP ? { truncated: true } : {}),
        };
      }),
      moreFiles: Math.max(0, all.length - DIFF_FILE_CAP),
      error: null,
    };
    if (!options.fetch) remember(diffCache, key, result);
    return result;
  } catch {
    return { files: [], moreFiles: 0, error: "fetch_failed" };
  }
}

export interface RepoReadme {
  kind: "html" | "markdown" | null;
  content: string;
  baseHref: string | null;
  error: string | null;
}

export async function fetchReadme(repoUrl: string | null, options: CommitOptions = {}): Promise<RepoReadme> {
  const ship = shipForRepo(repoUrl, options.env ?? process.env);
  if (!ship && repoUrl && parseGithubRepo(repoUrl)) {
    // The same raw README the ship gate reads (readme-source.ts), rendered on the desk by the safe markdown renderer.
    const repo = parseGithubRepo(repoUrl)!;
    const text = await fetchGithubReadme(repoUrl, options.fetch as typeof fetch | undefined);
    if (text === null) return { kind: null, content: "", baseHref: null, error: "fetch_failed" };
    if (!text) return { kind: null, content: "", baseHref: null, error: "not_found" };
    return { kind: "markdown", content: text.slice(0, 400_000), baseHref: `https://github.com/${repo.owner}/${repo.repo}/raw/HEAD/`, error: null };
  }
  if (!ship?.readme) return { kind: null, content: "", baseHref: null, error: "unsupported" };
  const body = [`# ${ship.readme.title}`, ...ship.readme.sections.map((section) => `## ${section.heading}\n\n${section.text}`)].join("\n\n");
  return { kind: "markdown", content: body, baseHref: null, error: null };
}
