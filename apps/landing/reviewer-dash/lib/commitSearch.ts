// Paging and search over a commit list. Pure and free of server imports, so the list (a client component) and commits.ts share it.
import type { Commit } from "./commits";

export const COMMITS_PER_PAGE = 10;
/** The newest commits the desk pages through and searches. Older history is read on the git host. */
export const MAX_LOADED_COMMITS = 300;

/** The rows a page shows, counted from 1. A page past either end falls back to that end. */
export function commitPage(total: number, page: number) {
  const pages = Math.max(1, Math.ceil(total / COMMITS_PER_PAGE));
  const current = Math.min(Math.max(page, 0), pages - 1);
  return { page: current, pages, from: total === 0 ? 0 : current * COMMITS_PER_PAGE + 1, to: Math.min(total, (current + 1) * COMMITS_PER_PAGE) };
}

/** Every word of the query must be in the message's first line, the author or a co-author, or start the SHA (4 characters or more). */
export function searchCommits(commits: readonly Commit[], query: string): Commit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...commits];
  return commits.filter((commit) => {
    const text = [commit.message, commit.author, ...(commit.coAuthors ?? [])].join("\n").toLowerCase();
    const sha = commit.sha.toLowerCase();
    return words.every((word) => text.includes(word) || (word.length >= 4 && sha.startsWith(word)));
  });
}

/** A later read can repeat commits when new ones were pushed in between, which moves every page along. */
export function appendCommits(loaded: readonly Commit[], next: readonly Commit[]): Commit[] {
  const seen = new Set(loaded.map((commit) => commit.sha));
  return [...loaded, ...next.filter((commit) => !seen.has(commit.sha))].slice(0, MAX_LOADED_COMMITS);
}

// GitHub links for what the desk does not load. They open in the reviewer's own browser; the desk sends no request.
export const githubHistoryUrl = (repo: string): string => `https://github.com/${repo}/commits`;

/** The commit itself for a SHA of 7 characters or more, otherwise GitHub's commit search in this repository. */
export function githubFindUrl(repo: string, query: string): { href: string; sha: boolean } {
  const q = query.trim();
  if (/^[0-9a-f]{7,40}$/i.test(q)) return { href: `https://github.com/${repo}/commit/${q}`, sha: true };
  return { href: `https://github.com/search?q=${encodeURIComponent(`repo:${repo} ${q}`)}&type=commits`, sha: false };
}
