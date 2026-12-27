import type { ReactNode } from "react";
import { Badge, EmptyState, formatDate, formatDateTime, Muted, Stat, StatGrid } from "@/reviewer-dash/app/_ui/ui";
import { longestDay } from "@/reviewer-dash/lib/hackatimeCharts";
import { formatSeconds, hackatimeMissingReason, type HackatimeReport } from "@/reviewer-dash/lib/hackatimeEvidence";
import type { SessionCounts } from "@/lib/platform/hackatime/review-evidence";
import { HackatimeDays } from "./HackatimeDays";

// Coding sessions are read live, so they arrive after the stored rows, or not at all.
export type SessionsState = { status: "loading" } | { status: "ready"; counts: SessionCounts } | { status: "none"; reason: string };

function syncStatus(report: HackatimeReport): string {
  if (report.sample) return "Sample data";
  if (!report.linked) return "Not linked";
  if (!report.syncStatus) return "Never synced";
  if (report.syncStatus === "ok") return "Synced";
  return report.syncError ? `${report.syncStatus} (${report.syncError})` : report.syncStatus;
}

function AccountFacts({ report }: { report: HackatimeReport }) {
  const accountBadge = report.sample ? (
    <Badge tone="warning">Sample data</Badge>
  ) : report.linked ? (
    <Badge tone="success">Linked</Badge>
  ) : (
    <Badge outline>Not linked</Badge>
  );
  const lastSync = report.lastSyncAt
    ? formatDateTime(report.lastSyncAt)
    : <Muted>{report.sample ? "Sample evidence" : "Never"}</Muted>;

  return (
    <dl className="grid grid-cols-1 gap-3 border-b border-[var(--border)] p-4 sm:grid-cols-3">
      <div>
        <dt className="hc-eyebrow">Account</dt>
        <dd className="mt-1 text-sm">{accountBadge}</dd>
      </div>
      <div>
        <dt className="hc-eyebrow">Last sync</dt>
        <dd className="mt-1 text-sm">{lastSync}</dd>
      </div>
      <div>
        <dt className="hc-eyebrow">Sync status</dt>
        <dd className="mt-1 text-sm">{syncStatus(report)}</dd>
      </div>
    </dl>
  );
}

function MissingEvidence({ report }: { report: HackatimeReport }) {
  const reason = hackatimeMissingReason(report);
  const message: Record<string, string> = {
    "No sample time": "No sample time is available for this entry.",
    "Not connected": "This person has not linked Hackatime.",
    "No Hackatime project linked":
      report.scope === "project"
        ? "This person has linked no Hackatime project to this project."
        : "This person has linked no Hackatime project to a LOADOUT project.",
    "Not synced yet": "Hackatime is linked but has not been read yet.",
    "Last sync failed": "Nothing is stored for this window, and the last read of Hackatime failed.",
    "No time recorded":
      report.scope === "project"
        ? "There are no stored rows in this project window."
        : "There are no stored Hackatime rows in the last 120 days.",
  };
  return (
    <div className="p-4">
      <EmptyState title={reason} icon="clock" />
      <p className="hc-caption mt-2 text-sm">{message[reason]}</p>
    </div>
  );
}

function sessionsHint(sessions: SessionsState): string {
  if (sessions.status === "loading") return "Reading Hackatime";
  if (sessions.status === "none") return sessions.reason;
  return sessions.counts.longestSeconds > 0 ? `Longest ${formatSeconds(sessions.counts.longestSeconds)}` : "Hackatime's own session count";
}

function Totals({ report, totalSeconds, sessions }: { report: HackatimeReport; totalSeconds: number; sessions?: SessionsState }) {
  const coded = report.days.filter((row) => row.seconds > 0);
  const longest = longestDay(report.days);
  return (
    <StatGrid label="Hackatime totals">
      <Stat
        label={report.scope === "project" ? "Coded on this project" : "Total Hackatime hours"}
        value={formatSeconds(totalSeconds)}
        icon="clock"
        hint={coded.length > 0 ? `First coded ${formatDate(coded[0].day)}, last ${formatDate(coded[coded.length - 1].day)}` : undefined}
      />
      {sessions && (
        <Stat
          label="Coding sessions"
          value={sessions.status === "ready" ? sessions.counts.total : <Muted>{sessions.status === "loading" ? "..." : "Not read"}</Muted>}
          hint={sessionsHint(sessions)}
        />
      )}
      {coded.length > 0 && (
        <Stat label="Days coded" value={coded.length} hint={`${formatSeconds(totalSeconds / coded.length)} on an average coding day`} />
      )}
      {longest && (
        <Stat label="Longest day" value={formatSeconds(longest.seconds)} tone={longest.flags.length > 0 ? "warning" : undefined}
          hint={longest.flags.length > 0 ? `${formatDate(longest.day)}, flagged` : formatDate(longest.day)} />
      )}
    </StatGrid>
  );
}

// A bar per Hackatime project. The share is of the time shown here, never of everything the builder codes.
function ProjectBars({ report, sessions }: { report: HackatimeReport; sessions?: SessionsState }) {
  const total = report.projects.reduce((sum, project) => sum + project.seconds, 0);
  const longest = Math.max(1, ...report.projects.map((project) => project.seconds));
  const timed = new Set(report.projects.map((project) => project.name));
  const untimed = report.projectNames.filter((name) => !timed.has(name));
  const counts = sessions?.status === "ready" ? sessions.counts.byProject : {};
  if (report.projectNames.length === 0) return null;
  return (
    <section className="border-b border-[var(--border)] p-4">
      <p className="hc-eyebrow mb-3">{report.scope === "project" ? "Hackatime projects linked to this ship" : "Hackatime projects"}</p>
      {report.projects.length > 0 && (
        <ul className="flex flex-col gap-4">
          {report.projects.map((project) => (
            <li key={project.name} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                <span className="min-w-0 break-all font-bold">{project.name}</span>
                <span className="hc-mono ml-auto">{formatSeconds(project.seconds)}</span>
                <Muted className="hc-mono text-xs">{Math.round((project.seconds / Math.max(1, total)) * 100)}%</Muted>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--sunken)]" aria-hidden="true">
                <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(project.seconds / longest) * 100}%` }} />
              </div>
              <p className="hc-caption flex flex-wrap gap-x-5 gap-y-1 text-xs">
                {counts[project.name] > 0 && <span>{counts[project.name]} coding session{counts[project.name] === 1 ? "" : "s"}</span>}
                <span>first coded {formatDate(project.firstDay)}</span>
                <span>last coded {formatDate(project.lastDay)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {untimed.length > 0 && (
        <p className={`hc-caption break-words text-sm ${report.projects.length > 0 ? "mt-4" : ""}`}>
          {report.totalSeconds === null || report.projects.length > 0 ? "No time stored here: " : ""}
          {untimed.join(", ")}
        </p>
      )}
    </section>
  );
}

// One person's Hackatime evidence. `children` is the live detail (languages, trust, time by file), shown where a page can read it.
export function HackatimePanel({ report, sessions, children }: { report: HackatimeReport; sessions?: SessionsState; children?: ReactNode }) {
  if (report.totalSeconds === null) {
    return (
      <div>
        <AccountFacts report={report} />
        <ProjectBars report={report} />
        <MissingEvidence report={report} />
        {children}
      </div>
    );
  }
  return (
    <div>
      <div className="border-b border-[var(--border)] p-4">
        <Totals report={report} totalSeconds={report.totalSeconds} sessions={sessions} />
      </div>
      <div className="border-b border-[var(--border)] p-4">
        {report.days.length === 0 ? (
          <p className="hc-caption text-sm">Daily rows are not available for this sample evidence.</p>
        ) : (
          <HackatimeDays days={report.days} windowLabel={report.scope === "project" ? "in the project window" : "in the last 120 days"} />
        )}
      </div>
      <ProjectBars report={report} sessions={sessions} />
      {children}
      <AccountFacts report={report} />
    </div>
  );
}
