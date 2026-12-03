"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Input } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Status } from "@/components/ui/Status";
import { reviewQueueHref } from "@/lib/platform/nav";

type QueueKind = "software" | "hardware";
type Row = { id: number; name: string; owner_name: string | null; project_type: string | null; wait_start: string; shipped_at: string };
type Queue = { waiting: Row[]; final_checks: Row[] };
type Snapshot = {
  generated_at: string;
  reviewed_24h: { approved: number; needs_changes: number };
  queues: Record<QueueKind, Queue>;
};

function matches(row: Row, search: string) {
  if (/^#\d+$/.test(search)) return String(row.id) === search.slice(1);
  const term = search.toLowerCase().replace(/^@/, "");
  return String(row.id) === term || row.name.toLowerCase().includes(term) || row.owner_name?.toLowerCase().includes(term);
}

function updatedAt(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false });
}

function waitTime(start: string, now: string) {
  const hours = Math.max(0, Math.floor((Date.parse(now) - Date.parse(start)) / 3_600_000));
  if (hours === 0) return "Under 1 hour";
  if (hours < 24) return `${hours}h`;
  const rest = hours % 24;
  return rest ? `${Math.floor(hours / 24)}d ${rest}h` : `${Math.floor(hours / 24)}d`;
}

export function ReviewQueue({ initialSearch, visitor = false }: { initialSearch: string; visitor?: boolean }) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [offline, setOffline] = useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [copyStatus, setCopyStatus] = useState("");
  const baseline = useRef(new Map<string, number | null>());
  const [movement, setMovement] = useState<{ key: string; text: string }>();
  const term = search.trim();
  // The search looks in both queues, so there is no queue to pick: the result says which one the project is in.
  const hits = (["software", "hardware"] as const).flatMap((queueKind) => {
    const waitingRows = snapshot?.queues[queueKind].waiting ?? [];
    return waitingRows.map((row, index) => ({ kind: queueKind, row, position: index + 1, length: waitingRows.length })).filter(({ row }) => matches(row, term));
  });
  const final = (["software", "hardware"] as const).flatMap((queueKind) => snapshot?.queues[queueKind].final_checks.filter((row) => matches(row, term)) ?? []);
  const result = term && hits.length === 1 ? hits[0] : undefined;
  const kind = result?.kind ?? "software";
  const generatedAt = snapshot?.generated_at;
  const resultId = result?.row.id;
  const position = result?.position;
  const resultKey = resultId === undefined ? "" : `${kind}:${resultId}`;
  const shareId = resultId ?? (term && !hits.length && final.length === 1 ? final[0].id : undefined);

  useEffect(() => {
    const controller = new AbortController();
    let refreshing = false;
    const refresh = async () => {
      if (refreshing) return;
      refreshing = true;
      try {
        const response = await fetch("/api/review/queue", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Queue unavailable");
        const next: Snapshot = await response.json();
        if (controller.signal.aborted) return;
        setSnapshot(next);
        setOffline(false);
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 120_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName))) return;
      event.preventDefault();
      document.getElementById("review-queue-search")?.focus();
    };
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    if (!resultKey || position === undefined || !generatedAt) return;
    const storageKey = "loadout-review-queue-positions";
    try {
      const now = Date.parse(generatedAt);
      const history = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as Record<string, { position: number; at: number }>;
      for (const [key, item] of Object.entries(history)) {
        if (now - item.at > 30 * 86_400_000) delete history[key];
      }
      if (!baseline.current.has(resultKey)) baseline.current.set(resultKey, history[resultKey]?.position ?? null);
      history[resultKey] = { position, at: now };
      localStorage.setItem(storageKey, JSON.stringify(history));
      const previous = baseline.current.get(resultKey);
      if (previous == null) return;
      const change = previous - position;
      const spots = Math.abs(change) === 1 ? "spot" : "spots";
      const text = change === 0 ? "Same position as last visit." : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} ${spots} since your last visit.`;
      setMovement({ key: resultKey, text });
    } catch {
      // Queue lookup still works when local storage is unavailable.
    }
  }, [resultKey, position, generatedAt]);

  async function copyLink(id: number) {
    try {
      await navigator.clipboard.writeText(new URL(reviewQueueHref(id, kind === "hardware"), location.origin).href);
      setCopyStatus("Link copied.");
    } catch {
      setCopyStatus("Could not copy the link.");
    }
  }

  function retryQueue() {
    const url = new URL(window.location.href);
    if (search) url.searchParams.set("q", search);
    else url.searchParams.delete("q");
    window.location.assign(url.href);
  }

  const software = snapshot?.queues.software.waiting.length ?? 0;
  const hardware = snapshot?.queues.hardware.waiting.length ?? 0;
  const checked = snapshot ? snapshot.queues.software.final_checks.length + snapshot.queues.hardware.final_checks.length : 0;
  const total = software + hardware + checked;
  const firstReviews = [
    { label: "Software", count: software },
    { label: "Hardware", count: hardware },
  ];
  const status = snapshot ? "Live. Refreshes every 2 minutes." : "Loading queue…";

  return (
    <article className="pf-rq">
      <PageHeader title="Review Queue" lead="Find a project and see where it stands in review." />
      {offline ? (
        <Callout tone={snapshot ? "warning" : "error"} live>
          <div className="pf-rq-unavailable">
            <span>{snapshot ? "Refresh unavailable. Showing the last loaded positions." : "The queue is unavailable. Refresh to try again."}</span>
            <Button onClick={retryQueue}>Try again</Button>
          </div>
        </Callout>
      ) : (
        <p className="pf-rq-live" role="status">{status}</p>
      )}
      <section className="pf-rq-find pf-paper" aria-labelledby="review-search">
        <div className="pf-rq-find-head">
          <h2 id="review-search" className="pf-z-heading"><label htmlFor="review-queue-search">Find your project</label></h2>
          <kbd className="pf-rq-key" aria-hidden="true">/</kbd>
        </div>
        <Input id="review-queue-search" type="search" value={search} aria-describedby="review-search-hint"
          placeholder="Search projects" onChange={(event) => { setSearch(event.target.value); setCopyStatus(""); }}
          onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); setCopyStatus(""); } }} />
        <p className="pf-rq-hint" id="review-search-hint">Search by project name, builder handle or #ID. Press / to jump here.</p>
        <div aria-live="polite" aria-atomic="true">
          {term ? (
            <div className="pf-rq-result" data-state={!snapshot ? (offline ? "error" : "loading") : result || final.length ? "found" : "empty"}>
              {!snapshot ? (
                <div className="pf-rq-result-body">
                  <strong>{offline ? "Search is unavailable" : "Looking for your project…"}</strong>
                  <p>{offline ? "Your search is kept here. Try loading the queue again." : "Queue positions are loading."}</p>
                </div>
              ) : result ? (
                <div className="pf-rq-result-body">
                  <Status status="submitted" />
                  <strong className="pf-rq-position"><span className="pf-z-figure">#{result.position}</span>{" "}<span>of {result.length} in the {kind} queue</span></strong>
                  <p>{waitTime(result.row.wait_start, snapshot.generated_at)} waiting, {result.position - 1} ahead</p>
                  {movement?.key === resultKey ? <p className="pf-rq-hint">{movement.text}</p> : null}
                  <progress aria-label="Position in queue" value={result.position} max={result.length} />
                </div>
              ) : hits.length > 1 ? (
                <div className="pf-rq-result-body">
                  <strong>{hits.length} projects match</strong>
                  <p>Use an exact #ID to narrow your search.</p>
                </div>
              ) : final.length ? (
                <div className="pf-rq-result-body">
                  <Status status="second-pass" />
                  <strong>Passed first review, awaiting final checks</strong>
                  <p>{final.length === 1 ? "This project is past the first-review queue." : "Matching projects are past the first-review queue."}</p>
                </div>
              ) : (
                <div className="pf-rq-result-body">
                  <strong>No matching project in the queue</strong>
                  <p>Try a project name, builder handle or exact #ID.</p>
                </div>
              )}
              {shareId !== undefined ? <Button onClick={() => void copyLink(shareId)}>Copy link</Button> : null}
            </div>
          ) : null}
        </div>
        <p className={copyStatus ? "pf-rq-copy" : "pf-sr"} role="status">{copyStatus}</p>
      </section>
      <section className="pf-rq-pipeline" aria-labelledby="review-pipeline">
        <div className="pf-rq-pipeline-head pf-paper">
          <div>
            <h2 id="review-pipeline" className="pf-z-heading">Review pipeline</h2>
            {snapshot ? <p className="pf-rq-updated">Updated {updatedAt(snapshot.generated_at)} UTC</p> : <p className="pf-rq-updated">{offline ? "Counts unavailable" : "Fetching the latest counts"}</p>}
          </div>
          <p className="pf-rq-total"><strong className="pf-z-figure">{snapshot ? total : "–"}</strong>{" "}<span className="pf-z-label">projects in review</span></p>
        </div>
        <div className="pf-rq-flow" role="group" aria-label="Projects in review by stage" aria-busy={!snapshot && !offline}>
          <div className="pf-rq-first">
            {firstReviews.map((stage) => (
              <section className="pf-rq-lane pf-paper" key={stage.label} aria-label={`${stage.label}, first review`}>
                <div>
                  <h3 className="pf-z-heading">{stage.label}<span className="pf-sr">,</span><span className="pf-rq-stage-label"> first review</span></h3>
                  <p className="pf-z-label">{!snapshot ? "Awaiting count" : stage.count === 0 ? "No projects waiting" : "Waiting for first review"}</p>
                </div>
                <p className="pf-rq-stage-count"><strong className="pf-z-figure">{snapshot ? stage.count : "–"}</strong><span className="pf-z-label">projects</span></p>
              </section>
            ))}
          </div>
          <span className="pf-rq-join" aria-hidden="true">→</span>
          <section className="pf-rq-final pf-paper" aria-labelledby="review-final">
            <h3 id="review-final" className="pf-z-heading">Final checks</h3>
            <p className="pf-rq-stage-count"><strong className="pf-z-figure">{snapshot ? checked : "–"}</strong><span className="pf-z-label">projects</span></p>
            <p className="pf-rq-final-note">Passed first review</p>
            <p className="pf-z-label">{!snapshot ? "Awaiting count" : checked === 0 ? "No projects waiting for final checks." : "Awaiting final checks."}</p>
          </section>
        </div>
        <section className="pf-rq-activity pf-paper" aria-labelledby="review-activity">
          <div className="pf-rq-activity-total">
            <h3 id="review-activity" className="pf-z-heading">Last 24 hours</h3>
            <p className="pf-rq-verdicts"><strong className="pf-z-figure" data-size="md">{snapshot ? snapshot.reviewed_24h.approved + snapshot.reviewed_24h.needs_changes : "–"}</strong>{" "}<span className="pf-z-label">verdicts<span className="pf-sr"> in the last 24 hours</span></span></p>
          </div>
          <dl className="pf-rq-outcomes">
            <div><dt>Approved</dt><dd className="pf-z-figure" data-size="md" data-tone="ink">{snapshot ? snapshot.reviewed_24h.approved : "–"}</dd></div>
            <div><dt>Returned for changes</dt><dd className="pf-z-figure" data-size="md" data-tone="ink">{snapshot ? snapshot.reviewed_24h.needs_changes : "–"}</dd></div>
          </dl>
        </section>
        <p className="pf-rq-note pf-z-note">Counts only. Search for your own project above to see where it stands.</p>
      </section>
      {visitor ? (
        <nav className="pf-rq-next" aria-label="Next steps">
          <Link href="/docs/review">How review works</Link>
          <Link href="/docs">Browse the Docs</Link>
          <Link href="/">Back to LOADOUT</Link>
        </nav>
      ) : null}
    </article>
  );
}
