"use client";

// One person's Hackatime tab on the ship page: the stored evidence at once, then what is read live. Coding sessions come from the spans
// every connected ship already uses; the trust factor, languages, editors and time by file only where the site switched them on.
import { useEffect, useRef, useState, useTransition } from "react";
import { loadHackatimeFileTime, loadHackatimeInsights, loadHackatimeSessions } from "@/reviewer-dash/app/actions";
import { Badge, Button, Callout, Muted, Stat, StatGrid, type Tone } from "@/reviewer-dash/app/_ui/ui";
import { actionErrorMessage } from "@/reviewer-dash/app/_ui/actionError";
import { formatSeconds, type HackatimeReport } from "@/reviewer-dash/lib/hackatimeEvidence";
import type { Detail, Insights, SessionCounts } from "@/lib/platform/hackatime/review-evidence";
import type { FileTimeReport } from "@/lib/platform/hackatime/file-time";
import { HackatimeBreakdown } from "./HackatimeBreakdown";
import { HackatimePanel, type SessionsState } from "./HackatimePanel";

export type HackatimeDetailState = "not-connected" | "switched-off" | "on";

function useDetail<T>(load: () => Promise<Detail<T>>) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Detail<T> | null>(null);
  const run = () =>
    start(async () => {
      try {
        setResult(await load());
      } catch (error) {
        setResult({ ok: false, message: actionErrorMessage(error, "read Hackatime") });
      }
    });
  return { pending, result, run };
}

// Runs once, the first time the tab is open. Nothing is read for a reviewer who never looks.
function useOnceWhen(ready: boolean, run: () => void) {
  const ran = useRef(false);
  useEffect(() => {
    if (!ready || ran.current) return;
    ran.current = true;
    run();
  });
}

// Pixl's words for each level. Hackatime's "blue" means it has not scored the account.
const TRUST: Record<string, { tone: Tone; label: string; text: string }> = {
  green: { tone: "success", label: "green", text: "Hackatime has no fraud flags on this account." },
  yellow: { tone: "warning", label: "yellow", text: "Hackatime suspects this account. Check the time carefully." },
  red: { tone: "danger", label: "red", text: "Hackatime has convicted this account of fraud. Look closely before crediting any time." },
  blue: { tone: "neutral", label: "unscored", text: "Hackatime has not scored this account yet." },
};
TRUST.suspected = { ...TRUST.yellow, label: "suspected" };
TRUST.convicted = { ...TRUST.red, label: "convicted" };

export function HackatimeTrust({ trust }: { trust: Insights["trust"] }) {
  const known = trust ? (TRUST[trust.level] ?? { tone: "neutral" as const, label: trust.level, text: "Hackatime gave a level this desk does not know." }) : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="hc-eyebrow">Trust factor</p>
      {known ? <Badge tone={known.tone}>{known.label}</Badge> : <Badge outline>Not available</Badge>}
      <p className="hc-caption text-sm">{known?.text ?? "Hackatime gave no trust factor."} It is a reason to look closer, never a verdict.</p>
    </div>
  );
}

export function HackatimeFiles({ report }: { report: FileTimeReport }) {
  const longest = Math.max(1, ...report.files.map((file) => file.seconds));
  return (
    <div className="flex flex-col gap-4">
      <StatGrid label="Time by file">
        <Stat label="In files" value={formatSeconds(report.totalSeconds)} />
        <Stat label="In the project" value={formatSeconds(report.inProjectSeconds)} />
        <Stat label="Outside the project" value={formatSeconds(report.outsideSeconds)} hint="Terminal, AI tools, other folders" />
        <Stat label="Markdown files" value={formatSeconds(report.markdownSeconds)} hint="Notes rather than code" />
      </StatGrid>
      {report.missingDays > 0 && (
        <p className="hc-caption text-sm">
          {report.missingDays} day{report.missingDays === 1 ? "" : "s"} could not be read, so these totals may be short.
        </p>
      )}
      <ul className="flex flex-col gap-3" aria-label="Files by time">
        {report.files.map((file) => (
          <li key={`${file.inProject}:${file.path}`} className="flex flex-col gap-1 text-sm">
            <span className="flex items-baseline justify-between gap-3">
              <span className="hc-mono min-w-0 break-all">{file.path}</span>
              <span className="flex shrink-0 items-baseline gap-2">
                {!file.inProject && <Badge outline>Outside</Badge>}
                <span className="hc-mono">{formatSeconds(file.seconds)}</span>
              </span>
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-[var(--sunken)]" aria-hidden="true">
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.max(1, (file.seconds / longest) * 100)}%`, background: file.inProject ? "var(--chart-1)" : "var(--st-warn)" }}
              />
            </span>
          </li>
        ))}
      </ul>
      {report.otherSeconds > 0 && <p className="hc-caption text-sm">Plus {formatSeconds(report.otherSeconds)} in shorter files.</p>}
    </div>
  );
}

function InsightsBlock({ data }: { data: Insights }) {
  return (
    <>
      <div className="border-b border-[var(--border)] p-4"><HackatimeTrust trust={data.trust} /></div>
      <div className="border-b border-[var(--border)] p-4"><HackatimeBreakdown data={data} /></div>
    </>
  );
}

function LiveDetail({ projectId, userId, active }: { projectId: number; userId: string; active: boolean }) {
  const insights = useDetail<Insights>(() => loadHackatimeInsights(projectId, userId));
  const files = useDetail<FileTimeReport>(() => loadHackatimeFileTime(projectId, userId));
  useOnceWhen(active, insights.run);
  return (
    <>
      {insights.result?.ok ? (
        <InsightsBlock data={insights.result.data} />
      ) : (
        <div className="flex flex-col items-start gap-2 border-b border-[var(--border)] p-4" aria-live="polite">
          {insights.result ? (
            <>
              <Callout tone="neutral">{insights.result.message}</Callout>
              <Button type="button" variant="outline" size="sm" disabled={insights.pending} onClick={insights.run}>
                {insights.pending ? "Reading..." : "Try again"}
              </Button>
            </>
          ) : (
            <Muted className="text-sm">Reading the trust factor, languages and editors from Hackatime...</Muted>
          )}
        </div>
      )}
      <section className="border-b border-[var(--border)] p-4" aria-label="Time by file">
        <p className="hc-eyebrow mb-3">Time by file</p>
        {files.result?.ok ? (
          <HackatimeFiles report={files.result.data} />
        ) : (
          <div className="flex flex-col items-start gap-2">
            <Button type="button" variant="outline" size="sm" disabled={files.pending} onClick={files.run}>
              {files.pending ? "Reading..." : "Load time by file"}
            </Button>
            <Muted className="text-xs">One read of Hackatime per coding day, so it can take a few seconds.</Muted>
            {files.result && <Callout tone="neutral">{files.result.message}</Callout>}
          </div>
        )}
      </section>
    </>
  );
}

function sessionsState(result: Detail<SessionCounts> | null): SessionsState {
  if (!result) return { status: "loading" };
  return result.ok ? { status: "ready", counts: result.data } : { status: "none", reason: result.message };
}

export function HackatimePerson({
  projectId,
  userId,
  report,
  state,
  active,
}: {
  projectId: number;
  userId: string;
  report: HackatimeReport;
  /** Unset for a sample ship: nothing is read for it. */
  state?: HackatimeDetailState;
  /** Whether the Hackatime tab is the one open. */
  active: boolean;
}) {
  const sessions = useDetail<SessionCounts>(() => loadHackatimeSessions(projectId, userId));
  const live = state !== undefined && state !== "not-connected" && report.totalSeconds !== null;
  useOnceWhen(active && live, sessions.run);

  if (state === undefined) {
    const sample = report.sampleDetail;
    return (
      <HackatimePanel report={report} sessions={sample && { status: "ready", counts: sample.sessions }}>
        {sample && <InsightsBlock data={sample.insights} />}
      </HackatimePanel>
    );
  }
  return (
    <HackatimePanel report={report} sessions={live ? sessionsState(sessions.result) : undefined}>
      {state === "on" && report.linked ? (
        <LiveDetail projectId={projectId} userId={userId} active={active} />
      ) : state !== "on" ? (
        <p className="hc-caption border-b border-[var(--border)] px-4 py-3 text-sm">
          {state === "not-connected"
            ? "Hackatime isn't connected on this site."
            : "Languages, editors, time by file and the trust factor are switched off on this site."}
        </p>
      ) : null}
    </HackatimePanel>
  );
}
