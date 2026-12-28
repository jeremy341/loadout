"use client";

import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "@/reviewer-dash/app/_ui/review-desk.css";
import type { Commit, CommitDiff, CommitResult } from "@/reviewer-dash/lib/commits";
import { appendCommits, commitPage, COMMITS_PER_PAGE, githubFindUrl, githubHistoryUrl, MAX_LOADED_COMMITS, searchCommits } from "@/reviewer-dash/lib/commitSearch";
import { Badge, Button, Callout, EmptyState, formatDate, formatDateTime, Icon, Input, Mono, Muted, TextLink } from "@/reviewer-dash/app/_ui/ui";

const number = (value: number) => value.toLocaleString("en-US");

// The commit list isn't GitHub-only, so error copy names whichever host
// actually answered instead of blaming GitHub for a Codeberg timeout.
function hostLabel(result: CommitResult): string {
  return result.host ?? "The git host";
}

function tokenEnv(result: CommitResult): string {
  if (result.provider === "gitlab") return "GITLAB_TOKEN";
  if (result.provider === "forgejo") return "FORGEJO_TOKEN";
  return "LOADOUT_GITHUB_TOKEN";
}

function fmtGap(s: number): string {
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

// "0m" is only ever a measured zero. With no measurement the cell gives the reason instead. A normal value is plain text, so
// that the badge under two minutes is what stands out; its word "coded" shows where the column head does not (stacked rows).
function TrackedBadge({ secs, note = "not read here" }: { secs?: number; note?: string }) {
  if (secs === undefined) return <Muted className="text-xs">Time: {note}</Muted>;
  if (secs < 120)
    return (
      <span title="Almost no tracked coding time between this commit and the previous one: code appeared without coding.">
        <Badge tone="danger">{secs === 0 ? "0m" : secs < 60 ? "<1m" : "1m"} coded</Badge>
      </span>
    );
  const h = secs / 3600;
  return (
    <span title="Hackatime coding time between this commit and the previous one">
      {h >= 1 ? `${h.toFixed(1)}h` : `${Math.round(secs / 60)}m`}
      <span className="rv-coded-word"> coded</span>
    </span>
  );
}

function Notice({ tone, children }: { tone: "danger" | "warning" | "neutral"; children: React.ReactNode }) {
  return (
    <div className="p-4">
      <Callout tone={tone} icon="important">
        {children}
      </Callout>
    </div>
  );
}

// One fetch per commit per page view, shared by the hover preview and the
// inline view. A commit never changes, so there is nothing to invalidate.
const diffRequests = new Map<string, Promise<CommitDiff>>();

function loadDiff(projectId: number, sha: string): Promise<CommitDiff> {
  const key = `${projectId}:${sha}`;
  let request = diffRequests.get(key);
  if (!request) {
    request = fetch(`/api/projects/${projectId}/commits/${sha}`)
      .then(async (res) => (res.ok ? ((await res.json()) as CommitDiff) : { files: [], moreFiles: 0, error: `http_${res.status}` }))
      .catch(() => ({ files: [], moreFiles: 0, error: "fetch_failed" }));
    diffRequests.set(key, request);
    // Let a failed load be retried on the next open.
    void request.then((d) => {
      if (d.error) diffRequests.delete(key);
    });
  }
  return request;
}

const DIFF_ERRORS: Record<string, string> = {
  unsupported: "This git host doesn't expose commit diffs. Open the commit to read it there.",
  rate_limited: "The git host's rate limit was hit. Try again in a bit.",
  not_found: "That commit couldn't be found on the host.",
};

function lineKind(line: string): string | undefined {
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "del";
  return undefined;
}

// Every file can be opened and closed. Lockfiles and very long diffs start
// closed so they don't bury the files worth reading.
const LONG_DIFF_LINES = 400;
const NOISE_FILE_RX = /(^|\/)(package-lock\.json|bun\.lockb?|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock|composer\.lock|Gemfile\.lock|go\.sum)$|\.min\.(js|css)$|\.map$/;

function startsCollapsed(file: CommitDiff["files"][number]): boolean {
  if (NOISE_FILE_RX.test(file.path)) return true;
  return (file.patch?.split("\n").length ?? 0) > LONG_DIFF_LINES;
}

function DiffView({ projectId, sha }: { projectId: number; sha: string }) {
  const [diff, setDiff] = useState<CommitDiff | null>(null);

  useEffect(() => {
    let live = true;
    void loadDiff(projectId, sha).then((d) => {
      if (live) setDiff(d);
    });
    return () => {
      live = false;
    };
  }, [projectId, sha]);

  if (!diff) return <p className="hc-caption p-4 text-sm">Loading diff...</p>;
  if (diff.error) return <p className="hc-caption p-4 text-sm">{DIFF_ERRORS[diff.error] ?? "Couldn't load this diff right now."}</p>;
  if (diff.files.length === 0) return <p className="hc-caption p-4 text-sm">This commit changed no files.</p>;

  return (
    <div className="hc-diff">
      {diff.files.map((file) => (
        <details key={file.path} className="hc-diff-file" open={!startsCollapsed(file)}>
          <summary>
            <Mono>{file.path}</Mono>
            {file.status !== "modified" && <Badge>{file.status}</Badge>}
            <span className="hc-mono ml-auto shrink-0 text-xs tabular-nums">
              <span className="rv-add">+{file.additions}</span>{" "}
              <span className="rv-del">-{file.deletions}</span>
            </span>
          </summary>
          {file.patch ? (
            <pre>
              {file.patch.split("\n").map((line, i) => (
                <span key={i} data-kind={lineKind(line)}>
                  {line || " "}
                  {"\n"}
                </span>
              ))}
            </pre>
          ) : (
            <p className="hc-caption px-3 py-2 text-xs">Binary file, or too large for the host to show inline.</p>
          )}
          {file.truncated && <p className="hc-caption px-3 py-2 text-xs">Diff cut off here. Open the commit for the rest.</p>}
        </details>
      ))}
      {diff.moreFiles > 0 && (
        <p className="hc-caption p-3 text-xs">And {diff.moreFiles} more files. Open the commit to see them all.</p>
      )}
    </div>
  );
}

// The preview floats over the page, because the table's own scroll region would cut it off. It opens under the hash, or above it
// when there is more room there.
function popoverPlace(hash: Element): CSSProperties {
  const box = hash.getBoundingClientRect();
  const width = Math.min(820, window.innerWidth * 0.7);
  const below = window.innerHeight - box.bottom;
  const above = box.top;
  const under = below >= above;
  return {
    position: "fixed",
    left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)),
    width,
    top: under ? box.bottom + 2 : "auto",
    bottom: under ? "auto" : window.innerHeight - box.top + 2,
    maxHeight: (under ? below : above) - 12,
    overflow: "auto",
  };
}

// A commit row. Hovering the hash previews the diff in a popover; clicking the
// message opens it in a row underneath, where it stays until closed.
function CommitRow({
  commit: c,
  dump,
  gap,
  projectId,
  columns,
  hasStats,
}: {
  commit: Commit;
  dump: boolean;
  gap?: number;
  projectId?: number;
  columns: number;
  hasStats: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ style: CSSProperties; host: Element } | null>(null);
  const hash = useRef<HTMLAnchorElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  const canDiff = projectId !== undefined;
  // "Oct 15, 09:12 UTC": the date leads, the time goes under it.
  const [day, time] = c.date ? formatDateTime(c.date).split(", ") : ["-"];

  function schedule(show: boolean, delay: number) {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const anchor = hash.current;
      if (!show) setPreview(null);
      else if (anchor) setPreview((shown) => shown ?? { style: popoverPlace(anchor), host: anchor.closest(".admin-shell") ?? document.body });
    }, delay);
  }

  // Scrolling moves the hash out from under a floating preview, so it closes. Scrolling inside the preview does not.
  useEffect(() => {
    if (!preview) return;
    const close = (e: Event) => {
      if (!popover.current?.contains(e.target as Node)) setPreview(null);
    };
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [preview]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  return (
    <>
      <tr data-open={canDiff && open ? "" : undefined}>
        <td className="rv-commit-when" title={c.date ? formatDateTime(c.date) : undefined}>
          <span>{day}</span>
          <span className="rv-commit-time">
            {time && <Muted>{time}</Muted>}
            {gap !== undefined && (
              <span title="Wall-clock time since the previous commit">
                <Muted>+{fmtGap(gap)}</Muted>
              </span>
            )}
          </span>
        </td>
        <td className="rv-commit-sha relative whitespace-nowrap">
          <a
            ref={hash}
            href={c.url}
            target="_blank"
            rel="noreferrer"
            className="hc-link inline-block py-1"
            onMouseEnter={canDiff && !open ? () => schedule(true, 350) : undefined}
            onMouseLeave={canDiff ? () => schedule(false, 200) : undefined}
            title={c.sha}
          >
            <Mono>{c.sha.slice(0, 7)}</Mono>
          </a>
          {canDiff &&
            preview &&
            !open &&
            createPortal(
              <div
                ref={popover}
                className="hc-diff-popover"
                style={preview.style}
                data-lenis-prevent
                onMouseEnter={() => schedule(true, 0)}
                onMouseLeave={() => schedule(false, 200)}
              >
                <DiffView projectId={projectId} sha={c.sha} />
              </div>,
              preview.host,
            )}
        </td>
        <td className="rv-commit-message">
          <div className="flex flex-wrap items-center gap-2">
            {canDiff ? (
              <button
                type="button"
                className="hc-commit-toggle min-w-0"
                aria-expanded={open}
                onClick={() => {
                  setPreview(null);
                  setOpen((o) => !o);
                }}
              >
                <Icon glyph={open ? "down-caret" : "right-caret"} size={16} className="hc-muted shrink-0" />
                <span className="min-w-0 break-words">{c.message}</span>
              </button>
            ) : (
              <span className="min-w-0 break-words">{c.message}</span>
            )}
            {dump && (
              <span title="A lot of added code with almost no tracked coding time behind it: a possible paste or AI dump. Read the diff.">
                <Badge tone="danger">Possible code dump</Badge>
              </span>
            )}
            {c.afterSubmit && (
              <span title="Committed after this ship was submitted, so it is not part of what was shipped.">
                <Badge tone="warning">After submit</Badge>
              </span>
            )}
            {c.ai && (
              <span title="Signed by an AI tool (co-author trailer, bot author or generated-with footer). Check the AI-used disclosure.">
                <Badge tone="purple">AI commit</Badge>
              </span>
            )}
            {c.coAuthors && c.coAuthors.length > 0 && (
              <span title="From the commit's Co-authored-by lines: people or tools the author field does not show.">
                <Badge outline>Co-authors: {c.coAuthors.join(", ")}</Badge>
              </span>
            )}
          </div>
        </td>
        {hasStats && (
          <td className="rv-commit-num">
            {c.additions !== undefined && (
              <span
                className={`hc-mono text-xs tabular-nums ${dump ? "font-bold" : ""}`}
                title={dump ? "Huge amount of code vs almost no tracked coding time: possible paste or AI dump." : "Lines added / removed"}
              >
                <span className="rv-add">+{c.additions}</span>{" "}
                <span className="rv-del">-{c.deletions ?? 0}</span>
              </span>
            )}
          </td>
        )}
        <td className="rv-commit-num">
          <TrackedBadge secs={c.tracked} note={c.trackedNote} />
        </td>
        <td className="whitespace-nowrap">
          <Muted>{c.author}</Muted>
        </td>
      </tr>
      {canDiff && open && (
        <tr className="hc-diff-row">
          <td colSpan={columns}>
            <DiffView projectId={projectId} sha={c.sha} />
          </td>
        </tr>
      )}
    </>
  );
}

// Pass projectId to let reviewers read each commit's diff in place.
export function CommitList({
  result: given,
  projectId,
  onCommitsChange,
  team = false,
  since,
}: {
  /** An update ship: a line marks where the commits of the last approval begin. */
  since?: string;
  /** More than one person on the ship: offers an author filter, and says whose time "Coded" is. */
  team?: boolean;
  result: CommitResult;
  projectId?: number;
  onCommitsChange?: (result: CommitResult) => void;
}) {
  // A reload shows its own answer until the page hands down a new list.
  const [reloaded, setReloaded] = useState<CommitResult | null>(null);
  useEffect(() => setReloaded(null), [given]);
  const result = reloaded ?? given;
  const [commits, setCommits] = useState(result.commits);
  const [hasMore, setHasMore] = useState(Boolean(result.hasMore));
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nextPage, setNextPage] = useState(2);
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const [author, setAuthor] = useState("");
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const tableWrap = useRef<HTMLDivElement>(null);
  const pager = useRef<HTMLElement>(null);
  // The list this component last handed up, so that its own older commits coming back down do not start over.
  const reported = useRef<CommitResult | null>(null);
  // Goes up when a different list arrives, so a read still on its way for the old one is dropped.
  const generation = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    if (result === reported.current) return;
    generation.current += 1;
    busy.current = false;
    setCommits(result.commits);
    setHasMore(Boolean(result.hasMore));
    setNextPage(2);
    setPage(0);
    setQuery("");
    setAuthor("");
    setLoadingMore(false);
    setReloading(false);
    setLoadError(null);
  }, [result]);

  const canLoad = projectId !== undefined && hasMore && commits.length < MAX_LOADED_COMMITS;

  // Reads older commits, 100 at a time, until `count` are loaded, the history ends or the cap is reached. False if a read failed.
  async function reload() {
    if (busy.current) return;
    busy.current = true;
    const started = generation.current;
    setReloading(true);
    setLoadError(null);
    let data: CommitResult | null = null;
    try {
      const res = await fetch(`/api/projects/${projectId}/commits?page=1`);
      if (res.ok) data = (await res.json()) as CommitResult;
    } catch {
      data = null;
    }
    if (started !== generation.current) return;
    busy.current = false;
    setReloading(false);
    // A failed reload keeps the list already on screen.
    if (!data || (data.error && commits.length > 0)) {
      setLoadError("Couldn't reload the commits. Try again in a moment.");
      return;
    }
    setReloaded(data);
    onCommitsChange?.(data);
  }
  const reloadButton = projectId !== undefined && (
    <Button type="button" variant="outline" size="sm" aria-disabled={reloading} onClick={() => void reload()}>
      {reloading ? "Reloading..." : "Reload"}
    </Button>
  );
  const withReload = (notice: ReactNode) => (
    <div className="flex flex-col items-start gap-2">
      {notice}
      <div className="px-4">{reloadButton}</div>
    </div>
  );

  async function loadUpTo(count: number): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    const started = generation.current;
    setLoadingMore(true);
    setLoadError(null);
    let loaded = commits;
    let more = hasMore;
    let next = nextPage;
    let failure: string | null = null;
    try {
      while (more && loaded.length < Math.min(count, MAX_LOADED_COMMITS)) {
        const res = await fetch(`/api/projects/${projectId}/commits?page=${next}`);
        if (!res.ok) {
          failure = `Failed to load older commits (HTTP ${res.status})`;
          break;
        }
        const data = (await res.json()) as CommitResult;
        if (data.error) {
          failure =
            data.error === "rate_limited"
              ? "GitHub's rate limit was hit, so older commits were not loaded. Try again in a bit."
              : "Failed to load older commits. Try again in a moment.";
          break;
        }
        const grown = appendCommits(loaded, data.commits);
        more = Boolean(data.hasMore) && grown.length > loaded.length;
        loaded = grown;
        next += 1;
      }
    } catch {
      failure = "Network error loading commits";
    }
    if (started !== generation.current) return false;
    busy.current = false;
    setLoadingMore(false);
    setLoadError(failure);
    if (next !== nextPage) {
      setCommits(loaded);
      setHasMore(more);
      setNextPage(next);
      reported.current = { ...result, commits: loaded, hasMore: more };
      onCommitsChange?.(reported.current);
    }
    return failure === null;
  }

  // Not a repo url, or a host that answers neither the Forgejo (Gitea/Codeberg)
  // nor the GitLab API. The ship can still be valid; we just can't list commits.
  if (result.error === "unsupported_host" || result.error === "not_github" || result.error === "unsupported")
    return (
      <EmptyState title="No commit API for this host" icon="github">
        {result.host ? `${result.host} isn't read here: the desk reads GitHub only. ` : ""}Open the repo link to review it by hand.
      </EmptyState>
    );
  if (result.error === "not_found")
    return withReload(
      <Notice tone="danger">
        <Mono>{result.repo}</Mono>: repo not found or private (404){result.host ? ` on ${result.host}` : ""}.
      </Notice>
    );
  if (result.error === "rate_limited")
    return withReload(
      <Notice tone="warning">
        {hostLabel(result)} API rate limit hit. This is not &ldquo;no commits&rdquo;, the list just couldn&apos;t be
        fetched right now. Wait a bit, then reload, or ask an owner to set {tokenEnv(result)} on the dashboard to raise
        the limit.
      </Notice>
    );
  if (result.error === "forbidden")
    return withReload(
      <Notice tone="warning">
        {hostLabel(result)} refused this request. Not a rate limit, and not &ldquo;no commits&rdquo;.
        {result.detail && <span className="hc-caption mt-1 block text-sm">{result.detail}</span>}
      </Notice>
    );
  if (result.error)
    return withReload(
      <EmptyState title="Couldn't load commits" icon="github">
        Open the repo link to check the commits, or reload.
      </EmptyState>
    );
  if (result.commits.length === 0 && commits.length === 0) return withReload(<EmptyState title="No commits" icon="github" />);

  const loaded = commits.length;
  // All the commits there are, when known: everything is loaded, or GitHub said how many.
  const total = !hasMore ? loaded : result.total === undefined ? undefined : Math.max(result.total, loaded);
  const scope = total === undefined ? MAX_LOADED_COMMITS : Math.min(total, MAX_LOADED_COMMITS);
  const searching = query.trim() !== "" || author !== "";
  const byAuthor = author === "" ? commits : commits.filter((c) => c.author === author || c.coAuthors?.includes(author));
  const matches = query.trim() !== "" ? searchCommits(byAuthor, query) : byAuthor;
  const authors = [...new Set(commits.flatMap((c) => [c.author, ...(c.coAuthors ?? [])]))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  // While browsing, the pages that can still be read are counted too.
  const count = searching ? matches.length : canLoad && total !== undefined ? scope : loaded;
  const range = commitPage(count, page);
  const shown = matches.slice(range.from - 1, range.to);
  const atStart = range.page === 0 || loadingMore;
  const atEnd = range.page === range.pages - 1 || loadingMore;
  const open = !searching && total === undefined;
  const older = hasMore && (total === undefined ? loaded >= MAX_LOADED_COMMITS : total > MAX_LOADED_COMMITS);
  const github = result.provider === "github" && result.repo ? result.repo : null;
  const covered = !hasMore
    ? `all ${number(loaded)} commits`
    : total === undefined
      ? `the newest ${number(loaded)} commits only`
      : `the newest ${number(loaded)} of ${number(total)} commits only`;
  // aria-disabled, not disabled: the button keeps keyboard focus when it reaches the first or last page.
  const turn = async (to: number) => {
    if (loadingMore || to < 0 || to >= range.pages || to === range.page) return;
    const needed = Math.min(count, (to + 1) * COMMITS_PER_PAGE);
    if (!searching && needed > loaded && !(await loadUpTo(needed))) return;
    setPage(to);
    if (tableWrap.current) tableWrap.current.scrollTop = 0;
    // A shorter or longer page moves the pager; keep it in view so it can be pressed again.
    requestAnimationFrame(() => pager.current?.scrollIntoView({ block: "nearest" }));
  };
  const search = (value: string) => {
    setQuery(value);
    setPage(0);
    if (tableWrap.current) tableWrap.current.scrollTop = 0;
  };
  const hasStats = commits.some((c) => c.additions !== undefined);
  const headers = ["When", "Commit", "Message", ...(hasStats ? ["Lines"] : []), "Coded", "Author"];

  // Wall-clock gap to the previous commit, in date order.
  const gaps = new Map<string, number>();
  const asc = commits.filter((c) => c.date).sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < asc.length; i++) {
    const s = (new Date(asc[i].date).getTime() - new Date(asc[i - 1].date).getTime()) / 1000;
    if (Number.isFinite(s) && s >= 0) gaps.set(asc[i].sha, s);
  }

  return (
    <div className="rv-commits">
      {/* One row: what is listed, and the search. What the search covers shows once something is typed. */}
      <div className="rv-commit-bar">
        <p className="hc-caption text-sm">
          <Mono>{result.repo}</Mono> · {total === undefined ? `${number(loaded)}+` : number(total)} commits
          {asc.length > 0 && (
            <>
              {" "}
              · {hasMore ? `${number(loaded)} loaded, ` : ""}
              {formatDate(asc[0].date)} to {formatDate(asc[asc.length - 1].date)}
            </>
          )}
        </p>
        {team && authors.length > 1 && (
          <select
            className="hc-input rv-commit-author"
            aria-label="Commit author"
            data-options={["All authors", ...authors].join("\n")}
            value={author}
            onChange={(e) => {
              setAuthor(e.target.value);
              setPage(0);
            }}
          >
            <option value="">All authors</option>
            {authors.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
        <label className="sr-only" htmlFor={searchId}>
          Search commits
        </label>
        <Input
          ref={searchInput}
          id={searchId}
          type="search"
          value={query}
          placeholder="Search commits"
          title="Message, author, co-author or SHA"
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${searchId}-scope`}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape" || query === "") return;
            e.preventDefault();
            search("");
          }}
        />
        {reloadButton}
      </div>
      <div className={searching ? "rv-commit-search" : "sr-only"}>
        <p role="status" className="text-sm font-bold tabular-nums">
          {searching ? `${number(matches.length)} matching ${matches.length === 1 ? "commit" : "commits"}` : ""}
        </p>
        <p id={`${searchId}-scope`} className="hc-caption text-sm">
          Searches {covered}.
        </p>
        {searching && canLoad && (
          <Button type="button" variant="outline" size="sm" aria-disabled={loadingMore} onClick={() => void loadUpTo(scope)}>
            {loadingMore ? "Loading..." : `Search the newest ${number(scope)}`}
          </Button>
        )}
        {query.trim() !== "" && hasMore && github && (
          <TextLink href={githubFindUrl(github, query).href} external>
            {githubFindUrl(github, query).sha ? "Open this SHA on GitHub" : "Search all history on GitHub"}
          </TextLink>
        )}
      </div>
      {searching && matches.length === 0 ? (
        <EmptyState title="No matching commits" icon="github">
          Nothing in {covered} matches.{" "}
          <button
            type="button"
            className="hc-link"
            onClick={() => {
              setAuthor("");
              search("");
              searchInput.current?.focus();
            }}
          >
            Clear search
          </button>
        </EmptyState>
      ) : (
      <div ref={tableWrap} className="hc-table-wrap" role="region" aria-label="Commits" tabIndex={0}>
        <table className="hc-table">
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h} className={h === "Lines" || h === "Coded" ? "rv-commit-num" : undefined} title={h === "Coded" ? `${team ? "The whole team's" : ""} Hackatime time since the previous commit`.trim() : undefined}>
                  {team && h === "Coded" ? "Team coded" : h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const dump =
                c.tracked !== undefined &&
                c.additions !== undefined &&
                c.additions >= 200 &&
                c.additions / (Math.max(c.tracked, 60) / 3600) > 1500;
              // Newest first, so the line goes above the first commit dated at or before the approval.
              const before = commits[commits.indexOf(c) - 1];
              const boundary = since !== undefined && c.date <= since && (before === undefined || before.date > since);
              return (
                <Fragment key={c.sha}>
                  {boundary && (
                    <tr className="rv-since">
                      <td colSpan={headers.length}>Approved {formatDate(since)} · older commits below</td>
                    </tr>
                  )}
                  <CommitRow commit={c} dump={dump} gap={gaps.get(c.sha)} projectId={projectId} columns={headers.length} hasStats={hasStats} />
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      <nav ref={pager} aria-label="Commit pages" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--border)] px-4 py-3">
        <span className="hc-caption text-sm tabular-nums" aria-live={searching ? "off" : "polite"}>
          {loadingMore
            ? "Loading older commits..."
            : `Page ${range.page + 1} of ${range.pages}${open ? " or more" : ""} · ${number(range.from)} to ${number(range.to)} of ${number(count)} ${searching ? "matches" : "commits"}`}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" aria-disabled={atStart} onClick={() => void turn(0)}>
            First
          </Button>
          <Button type="button" variant="outline" size="sm" aria-disabled={atStart} onClick={() => void turn(range.page - 1)}>
            Previous
          </Button>
          <Button type="button" variant="outline" size="sm" aria-disabled={atEnd} onClick={() => void turn(range.page + 1)}>
            Next
          </Button>
          <Button type="button" variant="outline" size="sm" aria-disabled={atEnd} onClick={() => void turn(range.pages - 1)}>
            Last
          </Button>
          {open && canLoad && (
            <Button type="button" variant="outline" size="sm" aria-disabled={loadingMore} onClick={() => void loadUpTo(loaded + 100)}>
              Load 100 more
            </Button>
          )}
        </div>
      </nav>
      {older && (
        <p className="hc-caption border-t border-[var(--border)] px-4 py-3 text-sm">
          The desk pages through the newest {number(MAX_LOADED_COMMITS)} commits.{" "}
          {github && (
            <TextLink href={githubHistoryUrl(github)} external>
              Read older history on GitHub
            </TextLink>
          )}
        </p>
      )}
      {loadError && (
        <div role="alert" className="hc-problem px-4 py-2 text-sm border-t border-[var(--border)]">
          {loadError}
        </div>
      )}
    </div>
  );
}
