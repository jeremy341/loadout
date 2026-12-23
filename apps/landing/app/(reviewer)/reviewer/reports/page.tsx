import "@/reviewer-dash/app/_ui/stacked-table.css";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listReports } from "@/reviewer-dash/lib/db";
import {
  Badge,
  Card,
  EmptyRow,
  Flash,
  LinkTabs,
  Muted,
  PageHeader,
  Table,
  TextLink,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";
import { REPEAT_THRESHOLD, REPORT_STATUS_TONE } from "./tones";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; verror?: string; error?: string; ok?: string }>;
}) {
  await requirePage("moderator");
  const { status, verror, error, ok } = await searchParams;
  const all = await listReports(500);

  const targetCounts = new Map<string, number>();
  const reporterCounts = new Map<string, number>();
  for (const r of all) {
    targetCounts.set(r.target_id, (targetCounts.get(r.target_id) ?? 0) + 1);
    reporterCounts.set(r.reporter_id, (reporterCounts.get(r.reporter_id) ?? 0) + 1);
  }

  const openCount = all.filter((r) => r.status === "open").length;
  const activeStatus =
    status === "resolved" || status === "dismissed" || status === "all" ? status : "open";
  const rows = activeStatus === "all" ? all : all.filter((r) => r.status === activeStatus);

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader
        title="Reports"
        count={openCount}
        description="Projects and posts flagged by other builders. Owners only. A report is read by a person; there is no automatic check."
      />

      <Flash error={verror ?? error} ok={ok} />

      <Card padding="flush">
        <LinkTabs
          active={activeStatus}
          tabs={[
            { key: "open", href: "/reports", label: "Open", count: openCount },
            { key: "resolved", href: "/reports?status=resolved", label: "Resolved" },
            { key: "dismissed", href: "/reports?status=dismissed", label: "Dismissed" },
            { key: "all", href: "/reports?status=all", label: "All", count: all.length },
          ]}
        />
        <div className="stk">
          <Table headers={["Reported builder", "Status", "Rule", "Reported by", "Filed"]}>
            {rows.map((r) => {
              const targetTotal = targetCounts.get(r.target_id) ?? 0;
              const reporterFlagged = (reporterCounts.get(r.reporter_id) ?? 0) >= REPEAT_THRESHOLD;
              return (
                <tr key={r.id}>
                  <td className="max-w-md min-w-56 whitespace-normal">
                    <div className="flex flex-wrap items-center gap-2">
                      <TextLink href={`/reports/${r.id}`} className="font-bold">
                        {r.target_name}
                      </TextLink>
                      {targetTotal >= REPEAT_THRESHOLD && (
                        <Badge tone="danger" icon="flag">
                          {targetTotal} reports
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 text-xs break-words">
                      <Muted>{r.subject}</Muted>
                    </div>
                    {r.reason && <div className="mt-1 line-clamp-2 text-sm break-words">{r.reason}</div>}
                  </td>
                  <td>
                    <Badge tone={REPORT_STATUS_TONE[r.status] ?? "neutral"}>
                      <span className="capitalize">{r.status}</span>
                    </Badge>
                  </td>
                  <td>
                    <Badge tone="neutral">{r.rule}</Badge>
                  </td>
                  <td data-label="By">
                    {!r.anonymous || reporterFlagged ? (
                      <span className="flex flex-wrap items-center gap-2">
                        {r.reporter_name}
                        {r.anonymous && (
                          <Badge tone="danger" icon="flag">
                            Unmasked
                          </Badge>
                        )}
                      </span>
                    ) : (
                      <Muted>Anonymous</Muted>
                    )}
                  </td>
                  <td className="whitespace-nowrap" data-label="Filed">
                    <Muted>{formatDateTime(r.created_at)}</Muted>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <EmptyRow colSpan={5} title="No reports here" icon="checkmark-all">
                Nothing matches this filter.
              </EmptyRow>
            )}
          </Table>
        </div>
      </Card>
    </div>
  );
}
