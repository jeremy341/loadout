"use client";

// Live Hackatime detail for one person on a real ship, read only when asked for: the trust factor, what they coded with, and time
// per file (Pixl's Hackatime report and file time card).
import { useState, useTransition } from "react";
import { loadHackatimeFileTime, loadHackatimeInsights } from "@/reviewer-dash/app/actions";
import { Badge, Button, Callout, Card } from "@/reviewer-dash/app/_ui/ui";
import { actionErrorMessage } from "@/reviewer-dash/app/_ui/actionError";
import { formatSeconds } from "@/reviewer-dash/lib/hackatimeEvidence";
import type { Detail, Insights } from "@/lib/platform/hackatime/review-evidence";
import type { FileTimeReport } from "@/lib/platform/hackatime/file-time";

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

function Trust({ trust }: { trust: Insights["trust"] }) {
  // Pixl shows Hackatime's "blue" as unscored.
  const tone = trust?.level === "green" ? "success" : trust?.level === "red" ? "danger" : trust?.level === "yellow" ? "warning" : undefined;
  return (
    <Card padding="compact">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="hc-heading text-sm">Hackatime trust factor</p>
        {trust ? <Badge tone={tone}>{trust.level === "blue" ? "unscored" : trust.level}</Badge> : <Badge outline>Not available</Badge>}
      </div>
      <p className="hc-caption mt-2 text-xs">Hackatime&apos;s own judgement of the account. It is a reason to look closer, never a verdict.</p>
    </Card>
  );
}

function Shares({ title, rows }: { title: string; rows: Insights["languages"] }) {
  if (rows.length === 0) return null;
  return (
    <div className="min-w-0">
      <p className="hc-eyebrow mb-2">{title}</p>
      <ul className="flex flex-col gap-1 text-sm">
        {rows.map((row) => (
          <li key={row.name} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-all">{row.name}</span>
            <span className="hc-mono shrink-0">{formatSeconds(row.seconds)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Files({ report }: { report: FileTimeReport }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        <strong>{formatSeconds(report.totalSeconds)}</strong> in files: {formatSeconds(report.inProjectSeconds)} inside the project,{" "}
        {formatSeconds(report.outsideSeconds)} outside it, {formatSeconds(report.markdownSeconds)} in notes (Markdown).
      </p>
      {report.missingDays > 0 && (
        <p className="hc-caption text-sm">
          {report.missingDays} day{report.missingDays === 1 ? "" : "s"} could not be read, so these totals may be short.
        </p>
      )}
      <ul className="divide-y divide-[var(--border)]">
        {report.files.map((file) => (
          <li key={`${file.inProject}:${file.path}`} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
            <span className="hc-mono min-w-0 break-all">{file.path}</span>
            <span className="flex shrink-0 items-baseline gap-2">
              {!file.inProject && <Badge outline>Outside</Badge>}
              <span className="hc-mono">{formatSeconds(file.seconds)}</span>
            </span>
          </li>
        ))}
      </ul>
      {report.otherSeconds > 0 && <p className="hc-caption text-sm">Plus {formatSeconds(report.otherSeconds)} in shorter files.</p>}
    </div>
  );
}

export function HackatimeDetail({ projectId, userId, state }: { projectId: number; userId: string; state: HackatimeDetailState }) {
  const insights = useDetail<Insights>(() => loadHackatimeInsights(projectId, userId));
  const files = useDetail<FileTimeReport>(() => loadHackatimeFileTime(projectId, userId));
  if (state !== "on") {
    return (
      <p className="hc-caption border-b border-[var(--border)] px-4 py-3 text-sm">
        {state === "not-connected"
          ? "Hackatime isn't connected on this site."
          : "Languages, editors, time by file and the trust factor are switched off on this site."}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3 border-b border-[var(--border)] p-4">
      {insights.result?.ok ? (
        <>
          <Trust trust={insights.result.data.trust} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Shares title="Languages in this project" rows={insights.result.data.projectLanguages} />
            <Shares title="Languages, all projects" rows={insights.result.data.languages} />
            <Shares title="Editors, all projects" rows={insights.result.data.editors} />
            <Shares title="Operating systems" rows={insights.result.data.operatingSystems} />
            <Shares title="Machines" rows={insights.result.data.machines} />
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <Button type="button" variant="outline" size="sm" disabled={insights.pending} onClick={insights.run}>
            {insights.pending ? "Reading..." : "Load trust factor, languages and editors"}
          </Button>
          {insights.result && <Callout tone="neutral">{insights.result.message}</Callout>}
        </div>
      )}
      {files.result?.ok ? (
        <Files report={files.result.data} />
      ) : (
        <div className="flex flex-col items-start gap-2">
          <Button type="button" variant="outline" size="sm" disabled={files.pending} onClick={files.run}>
            {files.pending ? "Reading..." : "Load time by file"}
          </Button>
          {files.result && <Callout tone="neutral">{files.result.message}</Callout>}
        </div>
      )}
    </div>
  );
}
