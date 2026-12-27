import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { BuilderName } from "@/reviewer-dash/app/_components/BuilderName";

import { getReport, reportCounts } from "@/reviewer-dash/lib/db";
import { resolveReport } from "@/reviewer-dash/app/actions";
import { BanForm, WarnForm } from "@/reviewer-dash/app/_components/Moderate";
import {
  ActionButton,
  Badge,
  Card,
  CardHeader,
  DescriptionList,
  Flash,
  Muted,
  PageHeader,
  Textarea,
  TextLink,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";
import { REPEAT_THRESHOLD, REPORT_STATUS_TONE } from "../tones";

export const dynamic = "force-dynamic";

export default async function ReportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const access = await requirePage("moderator");
  const owner = access.isOwner;
  const canOpenProject = access.isOwner || access.isReviewer;
  const { id } = await params;
  const { ok, error } = await searchParams;
  const report = await getReport(Number(id));
  if (!report) notFound();

  // Reports are for moderators and owners, so whoever is here can warn and propose a ban.
  const counts = await reportCounts(report.target_id, report.reporter_id);

  // Serial reporters get deanonymized to viewers; heavily-reported targets get
  // flagged for a closer look.
  const revealReporter = !report.anonymous || counts.byReporter >= REPEAT_THRESHOLD;
  const targetFlagged = counts.againstTarget >= REPEAT_THRESHOLD;

  // A warning from here starts with the report's rule and words that name the item only: the reporter's text is never sent on.
  const [kindWord, ...titleWords] = report.subject.split(": ");
  const warning = `A report about your ${kindWord.toLowerCase()} "${titleWords.join(": ")}" was upheld under the ${report.rule} rule. Please keep to the community rules.`;

  let reporterNote: string | null = null;
  if (report.anonymous && revealReporter) {
    reporterNote = `Asked to stay anonymous, revealed because they filed ${counts.byReporter} reports.`;
  } else if (report.anonymous) {
    reporterNote = "Identity hidden by the reporter.";
  } else if (counts.byReporter >= REPEAT_THRESHOLD) {
    reporterNote = `${counts.byReporter} reports filed.`;
  }

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader
        title={
          <>
            Report on {report.target_name}
            <Badge tone={REPORT_STATUS_TONE[report.status] ?? "neutral"}>
              <span className="capitalize">{report.status}</span>
            </Badge>
            {targetFlagged && (
              <Badge tone="danger" icon="flag">
                Repeat-reported ({counts.againstTarget})
              </Badge>
            )}
          </>
        }
        description={`Filed ${formatDateTime(report.created_at)}`}
      />

      <Flash error={error} ok={ok} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="Reason given" icon="message-simple" action={<Badge tone="neutral">{report.rule}</Badge>} />
            {report.reason ? (
              <p className="text-sm break-words whitespace-pre-wrap">{report.reason}</p>
            ) : (
              <Muted className="text-sm">The reporter did not give a reason.</Muted>
            )}
          </Card>

          <Card>
            <CardHeader title="Reported item" icon="docs" />
            {/* The project page is a reviewer's page, so a moderator who cannot open it reads the name. A post opens its project. */}
            <p className="text-sm break-words">
              {report.project_number && canOpenProject ? (
                <TextLink href={`/projects/${report.project_number}`}>{report.subject}</TextLink>
              ) : (
                report.subject
              )}
            </p>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="People" icon="people-2" />
            <DescriptionList
              items={[
                [
                  "Reported",
                  <div key="t">
                    <BuilderName id={report.target_id} linked={owner}>
                      {report.target_name}
                    </BuilderName>
                  </div>,
                ],
                [
                  "Reporter",
                  <div key="r">
                    {revealReporter ? (
                      <BuilderName id={report.reporter_id} linked={owner}>
                        {report.reporter_name}
                      </BuilderName>
                    ) : (
                      <Muted>Anonymous</Muted>
                    )}
                    {reporterNote && (
                      <div className="text-xs">
                        <Muted>{reporterNote}</Muted>
                      </div>
                    )}
                  </div>,
                ],
                ...(report.status !== "open" && report.handled_by
                  ? ([
                      [
                        <span key="h" className="capitalize">
                          {report.status} by
                        </span>,
                        <div key="hv">
                          {report.handled_by}
                          {report.handled_at && (
                            <div className="text-xs">
                              <Muted>{formatDateTime(report.handled_at)}</Muted>
                            </div>
                          )}
                        </div>,
                      ],
                    ] as [ReactNode, ReactNode][])
                  : []),
              ]}
            />
          </Card>

          <Card>
            <CardHeader title="Actions" icon="admin-badge" />
            <div className="flex flex-col gap-4">
              {report.status === "open" && (
                <form action={resolveReport} className="flex flex-col gap-2">
                  <input type="hidden" name="id" value={report.id} />
                  <Textarea name="note" rows={2} maxLength={500} aria-label="Note on the decision" placeholder="Note for staff (optional)" />
                  <div className="flex flex-wrap gap-2">
                    <ActionButton name="action" value="resolve" variant="success" size="sm" icon="checkmark" pendingLabel="Resolving...">
                      Mark resolved
                    </ActionButton>
                    <ActionButton name="action" value="dismiss" variant="outline" size="sm" pendingLabel="Dismissing..." confirm={`Dismiss this report on ${report.target_name}? It leaves the open list.`}>
                      Dismiss
                    </ActionButton>
                  </div>
                </form>
              )}

              <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-4">
                <p className="hc-eyebrow">On {report.target_name}</p>
                <div className="flex flex-col gap-2">
                  <WarnForm userId={report.target_id} rule={report.rule} message={warning} />
                  <BanForm userId={report.target_id} compact />
                </div>
              </div>

              {revealReporter && (
                <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-4">
                  <p className="hc-eyebrow">On the reporter, for false or abusive reports</p>
                  <div className="flex flex-col gap-2">
                    <WarnForm userId={report.reporter_id} />
                    <BanForm userId={report.reporter_id} compact />
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
