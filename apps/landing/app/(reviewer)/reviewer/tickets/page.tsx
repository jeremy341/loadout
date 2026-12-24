import "@/reviewer-dash/app/_ui/stacked-table.css";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { ticketStats, ticketActivity, resolverLeaderboard } from "@/reviewer-dash/lib/tickets";
import SlackName from "@/reviewer-dash/app/_ui/SlackName";
import {
  Card,
  CardHeader,
  EmptyRow,
  Muted,
  PageHeader,
  Stat,
  StatGrid,
  Table,
} from "@/reviewer-dash/app/_ui/ui";
import { TicketsClient } from "./TicketsClient";
import { TicketsActivityChart } from "./TicketsActivityChart";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tickets" };

async function ResolverLeaderboard() {
  const rows = (await resolverLeaderboard()).slice(0, 15);
  return (
    <Card padding="flush">
      <CardHeader title="Top resolvers" icon="trophy-fill" />
      <div className="stk">
        <Table headers={["#", "Helper", "Last 7 days", "Last 30 days", "All time"]}>
          {rows.map((r, i) => (
            <tr key={r.slackId}>
              <td data-inline>
                <Muted>{i + 1}</Muted>
              </td>
              <td className="font-bold">
                <SlackName id={r.slackId} fallback={`@${r.slackId}`} />
              </td>
              <td className="tabular-nums" data-label="Last 7 days">{r.last7d}</td>
              <td className="tabular-nums" data-label="Last 30 days">{r.last30d}</td>
              <td className="font-bold tabular-nums" data-label="All time">{r.total}</td>
            </tr>
          ))}
          {rows.length === 0 && <EmptyRow colSpan={5} title="No resolved tickets yet" icon="trophy-fill" />}
        </Table>
      </div>
    </Card>
  );
}

export default async function TicketsPage() {
  await requirePage("helper");
  const [stats, activity] = await Promise.all([ticketStats(), ticketActivity()]);

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader
        title="Tickets"
        count={stats.open}
        description="Support requests from builders. Reply in the thread or resolve from here."
      />

      <StatGrid>
        <Stat label="Total" value={stats.total} icon="list-bulleted" />
        <Stat label="Open" value={stats.open} icon="message-exclamation" />
        <Stat label="Resolved" value={stats.resolved} icon="checkmark" />
      </StatGrid>

      <Card>
        <CardHeader title="Tickets, last 30 days" icon="easel-analytics" action={<Muted className="text-xs">Created vs resolved per day</Muted>} />
        <TicketsActivityChart points={activity} />
      </Card>

      <TicketsClient />

      {/* Helpers are added and removed on Team & roles, the one place for staff changes (owner decision, 21 Dec 2026). */}
      <ResolverLeaderboard />
    </div>
  );
}
