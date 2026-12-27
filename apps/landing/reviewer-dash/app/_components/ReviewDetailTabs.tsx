"use client";

import { readEnabled } from "../_ui/shortcutKeys";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import { useEffect, useRef, useState, useTransition, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { AiTimePanel } from "@/reviewer-dash/app/_components/AiTimePanel";
import { ReadmePanel } from "@/reviewer-dash/app/_components/ReadmePanel";
import type { CommitResult } from "@/reviewer-dash/lib/commits";
import type { HackatimePersonReport, LapseEvidence } from "@/reviewer-dash/lib/hackatimeEvidence";
import type { JournalRow, ReviewAuditRow } from "@/reviewer-dash/lib/db";
import type { JournalPhoto } from "@/reviewer-dash/lib/journalPhotos";
import { ClampText } from "@/reviewer-dash/app/_components/ClampText";
import { DipCheckPanel } from "@/reviewer-dash/app/_components/DipCheckPanel";
import type { DipCheck } from "@/reviewer-dash/lib/doubleDipCheck";
import type { ReviewArchiveStatus, YswsShip } from "@/reviewer-dash/lib/ysws";
import { secondsSince } from "@/reviewer-dash/lib/sinceApproval";
import { TeamSummary, type TeamSummaryRow } from "@/reviewer-dash/app/_components/TeamSummary";
import { AiSplitNotice, type AiSplit } from "@/reviewer-dash/app/_components/AiSplitNotice";
import { CommitList } from "@/reviewer-dash/app/_components/CommitList";
import { renderMarkdown } from "@/reviewer-dash/lib/markdown";
import { HackatimePerson, type HackatimeDetailState } from "./HackatimeDetail";
import { LapsePanel } from "@/reviewer-dash/app/_components/LapsePanel";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { setJournalHours } from "@/reviewer-dash/app/actions";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { parseAuditNote, type AuditHeader } from "@/reviewer-dash/lib/auditNote";
import { hoursCut, round2 } from "@/reviewer-dash/lib/hours";
import { creditWord } from "@/reviewer-dash/lib/reviewStats";
import { isSafeUrl } from "@/reviewer-dash/lib/safeUrl";
import { Badge, Button, Callout, Card, CountBadge, EmptyState, formatDate, formatDateTime, Input, Mono, Muted, Textarea, TextLink, type Tone } from "@/reviewer-dash/app/_ui/ui";
import { actionErrorMessage } from "@/reviewer-dash/app/_ui/actionError";

const VERDICT_LABEL: Record<string, { label: string; tone: Tone }> = {
  approved: { label: "Approved", tone: "success" },
  first_pass_approved: { label: "Approved (1st pass)", tone: "success" },
  needs_changes: { label: "Needs changes", tone: "danger" },
  banned: { label: "Banned", tone: "danger" },
  first_pass_banned: { label: "Ban proposed", tone: "danger" },
  ban_overturned: { label: "Ban overturned", tone: "info" },
  sent_back: { label: "Sent back to first pass", tone: "info" },
  unshipped: { label: "Unshipped", tone: "info" },
  ban_lifted: { label: "Ban lifted", tone: "info" },
  reverted: { label: "Reverted", tone: "info" },
  hours_corrected: { label: "Hours corrected", tone: "warning" },
};

// The structured audit-note sections (buildAuditNote in lib/auditNote.ts),
// same labels as the Audit notes page.
const SECTION_LABEL: Record<AuditHeader, string> = {
  "TECHNICAL FEATURES": "Technical features",
  "DEFLATION REASON": "Deflation reason",
  "AGE JUSTIFICATION": "Age justification",
  NOTES: "Additional notes",
};

export interface YswsImport {
  ysws: string;
  hours: number;
  approvedAt: string | null;
}
// Per-entry credit, outside the main verdict form. Lowering it below the
// claimed hours needs a written reason, same rule as the verdict form's
// deflationReason (setJournalHours enforces it server-side too).
function JournalHoursForm({
  journalId,
  projectId,
  claimed,
  approvedHours,
  deflationReason,
}: {
  journalId: number;
  projectId: number;
  claimed: number;
  approvedHours: number | null;
  deflationReason: string | null;
}) {
  const [value, setValue] = useState(String(round2(Number(approvedHours ?? claimed))));
  // Seeded from the persisted reason so reopening shows what was written.
  const [reason, setReason] = useState(deflationReason ?? "");
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const numeric = Number(value);
  const willDeflate = value.trim() !== "" && Number.isFinite(numeric) && numeric < claimed;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    setResult(null);
    startTransition(async () => {
      try {
        const answer = await setJournalHours(fd);
        setResult(answer.error ? { ok: false, text: answer.error } : { ok: true, text: "Saved." });
      } catch (err) {
        setResult({ ok: false, text: actionErrorMessage(err, "save this entry's hours") });
      }
    });
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <input type="hidden" name="journalId" value={journalId} />
      <input type="hidden" name="projectId" value={projectId} />
      <label className="flex flex-wrap items-center gap-2">
        <span className="hc-label">Credit</span>
        <Input
          name="hours"
          type="number"
          min={0}
          max={claimed}
          step="0.01"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setResult(null);
          }}
          className="w-24"
        />
        <Muted className="text-sm">/ {claimed}h</Muted>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Set"}
        </Button>
        <span className="hc-save-status" data-tone="success" role="status">
          {result?.ok ? result.text : ""}
        </span>
      </label>
      {willDeflate && (
        <Textarea
          aria-label="Why lower this entry's hours"
          name="deflationReason"
          required
          rows={2}
          placeholder="Why lower this entry's hours? (required)"
          className="max-w-md"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      )}
      {result && !result.ok && (
        <div role="alert">
          <Callout tone="danger" icon="important">
            {result.text}
          </Callout>
        </div>
      )}
    </form>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="hc-eyebrow mb-1">{label}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{children}</p>
    </div>
  );
}

// The verdicts so far in one line, so a second reviewer sees at a glance whether changes were ever asked for.
export function reviewTally(audits: readonly Pick<ReviewAuditRow, "verdict">[]): string {
  const changes = audits.filter((a) => a.verdict === "needs_changes").length;
  const approvals = audits.filter((a) => a.verdict === "approved" || a.verdict === "first_pass_approved").length;
  const parts = [`${audits.length} past ${audits.length === 1 ? "review" : "reviews"}`];
  if (changes > 0) parts.push(`${changes} asked for changes`);
  if (approvals > 0) parts.push(`${approvals} ${approvals === 1 ? "approval" : "approvals"}`);
  return parts.join(" · ");
}

// What the reviewer of that verdict opened, and how long they had the ship open.
export function reviewEffort(v: Pick<ReviewAuditRow, "total_seconds" | "repo_opened" | "demo_opened">): string {
  const minutes = Math.round(v.total_seconds / 60);
  const time = minutes < 1 ? "under a minute" : `${minutes} min`;
  return `${time} on the ship · repo ${v.repo_opened ? "opened" : "not opened"} · demo ${v.demo_opened ? "opened" : "not opened"}`;
}

// Where an entry stands this cycle, in words, so an entry nobody has looked at never reads like an approved one.
function decisionState(action: string | null | undefined, cut: boolean): { label: string; tone: Tone } {
  if (action === "approve-all") return { label: "Approved", tone: "success" };
  if (action === "partial") return cut ? { label: "Lowered", tone: "warning" } : { label: "Approved", tone: "success" };
  if (action === "reject") return { label: "Rejected", tone: "danger" };
  if (action === "clarify") return { label: "Sent back to clarify", tone: "warning" };
  return { label: "Not decided · counts in full", tone: "neutral" };
}

// One journal entry. readOnly is an entry approved on an earlier ship: its hours were credited already, so it shows what was credited
// and offers no decision.
function JournalEntry({
  entry: j,
  projectId,
  contributor,
  readOnly = false,
  decidable = true,
  photos = [],
}: {
  entry: JournalRow;
  projectId: number;
  contributor: string | null;
  readOnly?: boolean;
  /** False where the viewer can't set this entry's hours. */
  decidable?: boolean;
  photos?: JournalPhoto[];
}) {
  const claimed = round2(Number(j.hours) || 0);
  const credited = j.approved_hours != null ? round2(Number(j.approved_hours)) : claimed;
  const deflated = !readOnly && hoursCut(Number(j.hours) || 0, j.approved_hours);
  const state = decisionState(j.review_action, deflated);
  return (
    <li className="flex flex-col gap-2 hc-list-row p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="min-w-0 break-words text-sm font-bold">{j.title || "Untitled entry"}</h3>
        <Muted className="text-xs">
          {formatDateTime(j.created_at)}
          {j.edited_at ? ` · edited ${formatDateTime(j.edited_at)}` : ""}
        </Muted>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {contributor && <Badge outline>{contributor}</Badge>}
        {readOnly ? (
          <Badge>{credited}h credited</Badge>
        ) : (
          <>
            <span className={deflated ? "line-through opacity-60" : ""}>
              <Badge>{claimed}h claimed</Badge>
            </span>
            {deflated && <Badge tone="warning">{credited}h credited</Badge>}
            <Badge tone={state.tone} outline={!j.review_action}>{state.label}</Badge>
          </>
        )}
      </div>
      <ClampText label={`entry ${j.title}`}>
        <div className="hc-markdown text-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(j.content) }} />
      </ClampText>
      {photos.length > 0 && (
        <ul className="rv-journal-photos" aria-label="Photos">
          {photos.map((photo, index) => {
            const src = `/api/projects/${projectId}/journal-photos/${photo.id}`;
            return (
              <li key={photo.id}>
                <a href={src} target="_blank" rel="noopener noreferrer">
                  <img src={src} alt={photo.alt || `Photo ${index + 1}`} width={photo.width} height={photo.height} loading="lazy" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {j.lapse_url && (
        <p className="break-all text-sm">
          <span className="font-semibold">Lapse recording: </span>
          <a href={j.lapse_url} target="_blank" rel="noopener noreferrer" className="underline">
            {j.lapse_url}
          </a>
        </p>
      )}
      {j.lapse_url && j.lapse_verified === false && <p className="text-sm">The host is unverified. Check the recording link manually.</p>}
      {!readOnly && decidable && (
        <JournalHoursForm journalId={j.id} projectId={projectId} claimed={claimed} approvedHours={j.approved_hours} deflationReason={j.deflation_reason} />
      )}
    </li>
  );
}

// What this ship's entries add up to, so a reviewer need not count them.
export function journalTotals(entries: readonly JournalRow[]) {
  const claimed = entries.reduce((sum, j) => sum + (Number(j.hours) || 0), 0);
  const credited = entries.reduce((sum, j) => sum + (Number(j.approved_hours ?? j.hours) || 0), 0);
  return { claimed: round2(claimed), credited: round2(credited), undecided: entries.filter((j) => !j.review_action).length };
}

type TabKey = "team" | "commits" | "readme" | "journals" | "reviews" | "ysws" | "hackatime" | "ai_time";

export function ReviewDetailTabs({
  aiSplit,
  projectId,
  commits,
  journals,
  contributorNames,
  reviewAudits,
  yswsShips,
  yswsArchiveStatus,
  yswsImport,
  hackatimeReports,
  hackatimeDetail,
  lapses,
  repoUrl,
  usedAi,
  aiNotes,
  noAiDeclaration,
  canViewAiTime,
  journalDecisions = true,
  journalPhotos = {},
  dipCheck,
  demoUrl = null,
  team,
  since,
}: {
  /** An update ship: when it was last approved. Commits and Hackatime mark what is new since. */
  since?: string;
  /** A real team ship: its people, shown on their own tab, which opens first. */
  team?: { ownerId: string; rows: TeamSummaryRow[] };
  /** The time check's split, shown above the commits. Left out for sample ships and for people on the project. */
  aiSplit?: AiSplit | null;
  projectId: number;
  commits: CommitResult;
  journals: JournalRow[];
  /** user_id -> display name, owner plus accepted collaborators. Entries are
   * only labelled when there's more than one contributor to tell apart. */
  contributorNames: Record<string, string>;
  reviewAudits: ReviewAuditRow[];
  yswsShips: YswsShip[];
  yswsArchiveStatus: ReviewArchiveStatus;
  yswsImport: YswsImport | null;
  /** One report per contributor with linked Hackatime projects. */
  hackatimeReports: HackatimePersonReport[];
  // Set for a real ship: whether live Hackatime detail can be read here.
  hackatimeDetail?: HackatimeDetailState;
  lapses: LapseEvidence[];
  repoUrl: string | null;
  usedAi: boolean;
  aiNotes: string | null;
  /** The ship carries no AI answer at all. */
  noAiDeclaration?: boolean;
  /** Owner or second-pass reviewer only - hidden from first-pass-only reviewers. */
  canViewAiTime: boolean;
  journalDecisions?: boolean;
  /** A real ship's saved double-dip check, null when none is saved. Left out for a sample ship. */
  dipCheck?: DipCheck | null;
  demoUrl?: string | null;
  /** Each entry's photos, by entry number. */
  journalPhotos?: Record<number, JournalPhoto[]>;
}) {
  const [tab, setTab] = useState<TabKey>(team ? "team" : "commits");
  // A desk id below 100000 is a sample ship (REAL_ID_BASE in lib/real.ts, which a client file cannot import). Its commits and Hackatime
  // time come from the sample evidence, not from a repository or from Hackatime.
  // On a team ship one person can be picked, and Journals and Hackatime show only theirs.
  const [picked, setPicked] = useState<string | null>(null);
  const people = Object.entries(contributorNames);
  const person = picked !== null && contributorNames[picked] !== undefined ? picked : null;
  const sampleShip = projectId < 100_000;
  // The time check's figures, when there are any to show.
  const split = aiSplit && aiSplit.humanSeconds + aiSplit.aiSeconds > 0 ? aiSplit : null;
  const sampleHackatime = hackatimeReports.some((person) => person.report.sample);
  const [commitsState, setCommitsState] = useState(commits);

  useEffect(() => {
    setCommitsState(commits);
  }, [commits]);

  // The page header links to #hackatime.
  const tabStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = () => {
      if (location.hash !== "#hackatime" || hackatimeReports.length === 0) return;
      setTab("hackatime");
      tabStrip.current?.scrollIntoView({ block: "nearest" });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [hackatimeReports.length]);

  const yswsMatches = yswsShips.filter((s) => s.urlMatch);
  // A count of 0 reads as "checked, none found", so the tab shows no number until something was compared.
  const yswsFound = yswsMatches.length + (yswsImport ? 1 : 0) + (dipCheck?.matches.length ?? 0);
  const multipleContributors = hackatimeReports.length > 1 || Object.keys(contributorNames).length > 1;

  // An update ship shows its own entries; the ones approved on an earlier ship fold away, read only, since their hours were credited.
  const theirJournals = journals.filter((j) => !j.tracked && (person === null || j.user_id === person));
  const currentJournals = theirJournals.filter((j) => !j.earlier_ship);
  const earlierJournals = theirJournals.filter((j) => j.earlier_ship);
  const theirReports = person === null ? hackatimeReports : hackatimeReports.filter((report) => report.userId === person);
  const totals = journalTotals(currentJournals);
  const tabs: { key: TabKey; label: string; count?: number | string }[] = [
    ...(team ? [{ key: "team" as const, label: "Team", count: team.rows.length }] : []),
    {
      key: "commits",
      label: "Commits",
      // No number when the list could not be read: a 0 would read as "no commits".
      count: commitsState.error ? undefined : (commitsState.total ?? (commitsState.hasMore ? `${commitsState.commits.length}+` : commitsState.commits.length)),
    },
    ...(repoUrl ? [{ key: "readme" as const, label: "README" }] : []),
    { key: "journals", label: "Journals", count: currentJournals.length },
    { key: "hackatime", label: "Hackatime" },
    { key: "reviews", label: "Past reviews", count: reviewAudits.length },
    { key: "ysws", label: "Other YSWS", count: yswsArchiveStatus === "ready" || yswsFound > 0 ? yswsFound : undefined },
    ...(canViewAiTime ? [{ key: "ai_time" as const, label: "AI time" }] : []),
  ];

  // Stored daily rows provide the observed range for the YSWS comparison.
  const trackedDays = hackatimeReports.flatMap((person) => person.report.days.map((row) => row.day)).sort();
  const trackedRange = trackedDays.length > 0 ? { first: trackedDays[0]!, last: trackedDays[trackedDays.length - 1]! } : null;

  // 1-9 open the tab at that position (same order as the strip). Ignored while
  // typing or with a modifier held, like ReviewShortcuts.
  const tabKeys = tabs.map((t) => t.key).join(",");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (!readEnabled() || document.querySelector("dialog[open]")) return;
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.isContentEditable || el.matches("input, textarea, select"))) return;
      if (!/^[1-9]$/.test(e.key)) return;
      const next = tabKeys.split(",")[Number(e.key) - 1] as TabKey | undefined;
      if (!next) return;
      e.preventDefault();
      setTab(next);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tabKeys]);

  // A real tablist: arrow/Home/End move between tabs, and only the active tab is in the Tab order.
  const onTabsKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const current = tabs.findIndex((t) => t.key === tab);
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    setTab(tabs[next]!.key);
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons[next]?.focus();
  };

  // Each panel can scroll, so each one takes keyboard focus.
  const panelProps = (key: TabKey) => ({
    id: `evidence-panel-${key}`,
    role: "tabpanel",
    "aria-labelledby": `evidence-tab-${key}`,
    tabIndex: 0,
    hidden: tab !== key,
  });

  return (
    <Card padding="flush" className="rv-evidence">
      <div ref={tabStrip} className="hc-tabs hc-tabs-fill hc-tabs-wrap" role="tablist" onKeyDown={onTabsKeyDown}>
        <SlidingPill id="ship-evidence" />
        {tabs.map((t, i) => (
          <button
            key={t.key}
            id={`evidence-tab-${t.key}`}
            type="button"
            role="tab"
            aria-controls={`evidence-panel-${t.key}`}
            aria-selected={tab === t.key}
            tabIndex={tab === t.key ? 0 : -1}
            className="hc-tab gap-2"
            onClick={() => setTab(t.key)}
            title={i < 9 ? `Shortcut: ${i + 1}` : undefined}
          >
            {t.label}
            {t.count !== undefined && <CountBadge>{t.count}</CountBadge>}
          </button>
        ))}
      </div>

      {/* One person's work. Commits aren't linked to people, so that tab has its own author filter. */}
      {people.length > 1 && (tab === "journals" || tab === "hackatime") && (
        <label className="rv-showing">
          Showing
          <select className="hc-input" value={person ?? ""} onChange={(e) => setPicked(e.target.value || null)}>
            <option value="">Everyone</option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}

      {team && (
        <div {...panelProps("team")}>
          {split && <AiSplitNotice split={split} />}
          <TeamSummary
            projectId={projectId}
            ownerId={team.ownerId}
            rows={team.rows}
            onPick={(id) => {
              setPicked(id);
              setTab("journals");
              tabStrip.current?.querySelector<HTMLButtonElement>("#evidence-tab-journals")?.focus();
            }}
          />
        </div>
      )}

      <div {...panelProps("commits")}>
        {sampleShip && (
          <DataNote kind="sample" className="mx-4 mt-3">
            No repository was read.
          </DataNote>
        )}
        {aiSplit !== undefined && !team && <AiSplitNotice split={aiSplit} />}
        <CommitList since={since} team={people.length > 1} result={commitsState} projectId={projectId} onCommitsChange={setCommitsState} />
      </div>

      <div {...panelProps("readme")}>
        <ReadmePanel projectId={projectId} active={tab === "readme"} />
      </div>

      <div {...panelProps("hackatime")}>
        {sampleHackatime && (
          <DataNote kind="sample" className="mx-4 mt-3">
            Hackatime is not connected; no account was queried.
          </DataNote>
        )}
        {person !== null && theirReports.length === 0 && <EmptyState title={`No Hackatime projects from ${contributorNames[person]}`} />}
        {theirReports.map(({ userId, name, report }) => (
          <div key={userId}>
            {multipleContributors && (
              <p className="hc-eyebrow px-4 pt-4">{contributorNames[userId] ?? name ?? "Contributor"}</p>
            )}
            {since && report.totalSeconds !== null && (
              <p className="px-4 pt-3 text-sm">
                <strong>{Math.round(secondsSince(report.days, since) / 360) / 10}h since the last approval</strong>
                <span className="hc-caption"> · {Math.round(report.totalSeconds / 360) / 10}h in all</span>
              </p>
            )}
            <HackatimePerson projectId={projectId} userId={userId} report={report} state={hackatimeDetail} active={tab === "hackatime"} />
          </div>
        ))}
        <section className="border-t border-[var(--border)]">
          <h3 className="hc-eyebrow px-4 pt-4">Lapses to watch</h3>
          <LapsePanel lapses={lapses} />
        </section>
      </div>

      <div {...panelProps("journals")}>
        {theirJournals.length === 0 ? (
          <EmptyState title={person === null ? "No journal entries" : `No journal entries from ${contributorNames[person]}`} icon="docs" />
        ) : (
          <>
            {currentJournals.length === 0 ? (
              <EmptyState title="No new journal entries on this ship" icon="docs" />
            ) : (
              <>
                <p className="hc-caption border-b border-[var(--border)] px-4 py-2 text-sm tabular-nums">
                  {currentJournals.length} {currentJournals.length === 1 ? "entry" : "entries"} · {totals.claimed}h claimed · {totals.credited}h
                  credited{totals.undecided > 0 ? ` · ${totals.undecided} not decided` : ""}
                </p>
              <ul>
                {currentJournals.map((j) => (
                  <JournalEntry key={j.id} entry={j} projectId={projectId} contributor={multipleContributors ? (contributorNames[j.user_id] ?? "unknown") : null} decidable={journalDecisions} photos={journalPhotos[j.id]} />
                ))}
              </ul>
              </>
            )}
            {earlierJournals.length > 0 && (
              <details className="hc-details border-t border-[var(--border)] p-4">
                <summary>
                  Approved on earlier ships ({earlierJournals.length})
                  <Muted className="text-xs font-normal">already credited, read only</Muted>
                </summary>
                <ul className="hc-details-body">
                  {earlierJournals.map((j) => (
                    <JournalEntry key={j.id} entry={j} projectId={projectId} contributor={multipleContributors ? (contributorNames[j.user_id] ?? "unknown") : null} readOnly photos={journalPhotos[j.id]} />
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>

      <div {...panelProps("ysws")}>
        {yswsImport && (
          <div className="border-b border-[var(--border)] p-4">
            <Callout tone="info" icon="important">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <Badge tone="info">imported from {yswsImport.ysws}</Badge>
                <Badge>{yswsImport.hours}h there</Badge>
                {yswsImport.approvedAt && (
                  <Muted className="text-xs">approved {formatDate(yswsImport.approvedAt)}</Muted>
                )}
              </div>
              The builder brought this in through the importer, so the earlier ship was declared up front. This is not an
              undisclosed double dip. Those {yswsImport.hours}h were not credited here; only time tracked since the
              import counts. Credit the new work, not the whole project.
            </Callout>
          </div>
        )}
        {dipCheck !== undefined ? (
          <DipCheckPanel check={dipCheck} repoUrl={repoUrl} demoUrl={demoUrl} />
        ) : yswsArchiveStatus === "not_connected" ? (
          <div className="p-4">
            <Callout tone="warning" icon="important">
              Not run: no archive of other programs is connected, so this ship was not compared with any. Do not treat this as a
              clean duplicate check. Look the repository and demo up by hand if you have doubts.
            </Callout>
          </div>
        ) : yswsArchiveStatus !== "ready" ? (
          <div className="p-4">
            <Callout tone="warning" icon="important">
              {yswsArchiveStatus === "loading"
                ? "Other YSWS evidence is still loading. Refresh this page to check for matching ships before making a final decision."
                : "Other YSWS evidence is unavailable. Do not treat this as a clean duplicate check; try again later."}
            </Callout>
          </div>
        ) : yswsMatches.length === 0 ? (
          <EmptyState title="No other YSWS ships" icon="checkmark">
            {yswsImport
              ? "The archive doesn't match this project's current repo or demo, so the links were edited since it was imported. The import record above still applies."
              : "This project's repo and demo aren't in the YSWS archive. No sign it was double-dipped."}
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-col gap-2 border-b border-[var(--border)] p-4">
              <Callout tone="danger" icon="important">
                This exact project also shipped to another YSWS.
              </Callout>
              {trackedRange && (
                <p className="hc-caption text-sm">
                  This project&apos;s own tracked coding time here:{" "}
                  <Mono>
                    {formatDate(trackedRange.first)} to{" "}
                    {formatDate(trackedRange.last)}
                  </Mono>
                  . Compare it against each ship&apos;s approval date below to judge overlap.
                </p>
              )}
            </div>
            <ul>
              {yswsMatches.map((s, i) => (
                <li key={i} className="flex flex-col gap-1 hc-list-row p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{s.ysws}</span>
                    <Badge tone="danger">same repo/demo as this submission</Badge>
                    <Badge>{s.hours}h</Badge>
                    <Muted className="ml-auto text-xs">
                      {s.approvedAt ? `approved ${formatDate(s.approvedAt)}` : "no date"}
                    </Muted>
                  </div>
                  {s.description && <p className="hc-caption break-words text-sm">{s.description}</p>}
                  <div className="flex gap-3 text-sm">
                    {s.codeUrl && s.codeUrl !== "null" && isSafeUrl(s.codeUrl) && (
                      <TextLink href={s.codeUrl} external>
                        Repo
                      </TextLink>
                    )}
                    {s.demoUrl && s.demoUrl !== "null" && isSafeUrl(s.demoUrl) && (
                      <TextLink href={s.demoUrl} external>
                        Demo
                      </TextLink>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div {...panelProps("reviews")}>
        {reviewAudits.length === 0 ? (
          <EmptyState title="No past reviews" icon="history">
            This is the first time anyone is reviewing it.
          </EmptyState>
        ) : (
          <>
          <p className="hc-caption border-b border-[var(--border)] px-4 py-2 text-sm">{reviewTally(reviewAudits)}</p>
          <ul>
            {reviewAudits.map((v, index) => {
              const meta = VERDICT_LABEL[v.verdict] ?? { label: v.verdict.replaceAll("_", " "), tone: "neutral" as const };
              const sections = v.audit_note ? parseAuditNote(v.audit_note) : null;
              const sectionKeys = sections
                ? (Object.keys(SECTION_LABEL) as AuditHeader[]).filter((h) => sections[h]?.trim())
                : [];
              const answers = v.field_answers ?? [];
              const hasMore = sectionKeys.length > 0 || !!v.note?.trim() || answers.length > 0 || !!v.no_fraud_score;
              return (
                <li key={v.id} className="hc-list-row p-3">
                  <details className="hc-details rv-review" open={index === 0}>
                    <summary>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <span className="min-w-0 flex-1">
                        {staffName(v.reviewer)}
                        {/* An unship, a lifted ban or an hour correction carries no hours of its own. */}
                        {v.claimed_hours !== null && (
                          <Muted>
                            {/* A verdict that credits nothing shows the claim only. */}
                            {v.approved_hours === null
                              ? ` · ${v.claimed_hours}h claimed`
                              : v.approved_hours !== v.claimed_hours
                                ? ` · ${v.claimed_hours}h → ${v.approved_hours}h ${creditWord(v.verdict)}`
                                : ` · ${v.claimed_hours}h ${creditWord(v.verdict)}`}
                          </Muted>
                        )}
                      </span>
                      <Muted className="text-xs font-normal">{formatDateTime(v.created_at)}</Muted>
                      {v.note?.trim() && <span className="rv-review-preview hc-caption text-sm font-normal">{v.note}</span>}
                    </summary>
                    <div className="hc-details-body flex flex-col gap-3">
                      {v.no_fraud_score && <p className="text-sm font-bold">No fraud score was run.</p>}
                      {v.note?.trim() && <Section label="Note to builder">{v.note}</Section>}
                      {sections && sectionKeys.map((h) => (
                        <Section key={h} label={SECTION_LABEL[h]}>
                          {sections[h]}
                        </Section>
                      ))}
                      {answers.length > 0 && (
                        <Section label="Review questions">
                          {answers.map((answer) => `${answer.label}: ${answer.value}`).join("\n")}
                        </Section>
                      )}
                      {!hasMore && <p className="hc-caption text-sm">No additional notes.</p>}
                      {v.total_seconds > 0 && <p className="hc-caption text-xs">{reviewEffort(v)}</p>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          </>
        )}
      </div>

      {canViewAiTime && (
        <div {...panelProps("ai_time")}>
          <AiTimePanel
            result={commitsState}
            usedAi={usedAi}
            aiNotes={aiNotes}
            noDeclaration={noAiDeclaration}
          />
        </div>
      )}
    </Card>
  );
}
