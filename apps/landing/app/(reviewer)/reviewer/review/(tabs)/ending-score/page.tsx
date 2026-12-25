import { notFound } from "next/navigation";
import { requirePage, requireGuidelinesAck } from "@/reviewer-dash/lib/guard";
import { databaseConfigured } from "@/lib/platform/db";
import { utcLabel } from "@/lib/platform/submission-deadline";
import { APPROVAL_POINTS, ENDING_SCORE_SHOWN, RETURN_POINTS, scoringWindow, timeLeft } from "@/reviewer-dash/lib/endingScore";
import { endingScoreRows } from "@/reviewer-dash/lib/reviewerRecords";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Badge, Card, CardHeader, EmptyRow, EmptyState, Table } from "@/reviewer-dash/app/_ui/ui";

export const metadata = { title: "Ending score" };
export const dynamic = "force-dynamic";

export default async function EndingScorePage() {
  if (!ENDING_SCORE_SHOWN) notFound();
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  const window = scoringWindow();
  if (!window) {
    return (
      <EmptyState title="No scoring window is set" icon="clock">
        The ending score counts reviews between two dates, and neither has been decided.
      </EmptyState>
    );
  }
  if (!databaseConfigured()) return <NotAvailableYet>There are no reviewer records to score here.</NotAvailableYet>;

  const rows = await endingScoreRows(window);
  const left = timeLeft(window, new Date());
  const mine = rows.find((row) => row.reviewerId === access.session.personId);
  const handedOut = rows.reduce((sum, row) => sum + row.points, 0);
  const stats: [string, string][] = [
    [left.open ? "Time left" : "Window", left.text],
    ["Your score", mine ? `${mine.points} (rank ${mine.rank})` : "0"],
    ["Points handed out", String(handedOut)],
  ];

  return (
    <div className="flex flex-col gap-6">
      <p className="hc-caption max-w-2xl text-sm">
        Reviews from {utcLabel(window.start)} to {utcLabel(window.end)}. An approval is worth {APPROVAL_POINTS} points; asking for
        changes or a ban is worth {RETURN_POINTS}. A first pass whose pay was removed, and a pass on your own ship, score nothing.
      </p>
      <Card>
        <dl className="grid gap-4 sm:grid-cols-3">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt className="hc-eyebrow">{label}</dt>
              <dd className="hc-stat-value mt-1">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card padding="flush">
        <CardHeader title="Scores" icon="leaders" count={rows.length} />
        <Table headers={["Rank", "Reviewer", "Approvals", "Changes and bans", "Points"]}>
          {rows.map((row) => (
            <tr key={row.reviewerId}>
              <td className="hc-mono">{row.rank}</td>
              <td className="break-words font-bold">
                {row.name} {row.reviewerId === access.session.personId && <Badge outline>You</Badge>}
              </td>
              <td className="hc-mono">{row.approvals}</td>
              <td className="hc-mono">{row.returns}</td>
              <td className="hc-mono font-bold">{row.points}</td>
            </tr>
          ))}
          {rows.length === 0 && <EmptyRow colSpan={5} title="No reviews in this window yet" icon="history" />}
        </Table>
      </Card>
    </div>
  );
}
