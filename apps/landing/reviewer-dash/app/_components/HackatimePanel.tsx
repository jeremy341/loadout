import { Badge, EmptyState, formatDateTime, Muted } from "@/reviewer-dash/app/_ui/ui";
import { formatSeconds, hackatimeMissingReason, type HackatimeFlag, type HackatimeReport } from "@/reviewer-dash/lib/hackatimeEvidence";

const FLAG_LABEL: Record<HackatimeFlag["kind"], string> = {
  suspicious: "High day compared with recent activity",
  capped: "Daily time cap applied",
  overlap: "Overlapping Hackatime projects mapped here",
};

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

function DailyEvidence({ report }: { report: HackatimeReport }) {
  if (report.totalSeconds === null) {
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

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <p className="hc-eyebrow">Total Hackatime hours</p>
        <p className="hc-stat-value mt-1">{formatSeconds(report.totalSeconds)}</p>
        {report.days.length > 0 && (
          <p className="hc-caption mt-1 text-sm">
            First coded {report.days[0].day}, last {report.days[report.days.length - 1].day}.
          </p>
        )}
      </div>
      {report.projects.length > 0 && (
        <div>
          <p className="hc-eyebrow mb-2">By project</p>
          <ul className="divide-y divide-[var(--border)]">
            {report.projects.map((project) => (
              <li key={project.name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm first:pt-0 last:pb-0">
                <span className="min-w-0 break-all font-bold">{project.name}</span>
                <span className="hc-caption">
                  {project.firstDay} to {project.lastDay}
                </span>
                <span className="hc-mono ml-auto">{formatSeconds(project.seconds)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="hc-eyebrow mb-2">
          {report.scope === "project" ? "By day in the project window" : "By day in the last 120 days"}
        </p>
        {report.days.length === 0 ? (
          <p className="hc-caption text-sm">Daily rows are not available for this sample evidence.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {report.days.map((row) => (
              <li key={row.day} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <time dateTime={row.day} className="hc-mono">{row.day}</time>
                  <span className="hc-mono">{formatSeconds(row.seconds)}</span>
                </div>
                {row.flags.map((flag) => (
                  <p key={`${row.day}-${flag.kind}`} className="text-sm">
                    <Badge tone="warning">{FLAG_LABEL[flag.kind]}</Badge>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function HackatimePanel({ report }: { report: HackatimeReport }) {
  return (
    <div>
      <AccountFacts report={report} />
      {report.projectNames.length > 0 && (
        <div className="border-b border-[var(--border)] px-4 py-3">
          <p className="hc-eyebrow mb-2">
            {report.scope === "project" ? "Mapped Hackatime projects" : "Hackatime project names"}
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {report.projectNames.map((name) => <li key={name} className="break-all">{name}</li>)}
          </ul>
        </div>
      )}
      <DailyEvidence report={report} />
    </div>
  );
}
