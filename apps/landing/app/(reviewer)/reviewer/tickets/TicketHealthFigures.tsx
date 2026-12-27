import { HEALTH_DAYS, type TicketHealth } from "@/reviewer-dash/lib/ticketHealth";
import { Muted } from "@/reviewer-dash/app/_ui/ui";

function hoursText(hours: number | null): string {
  if (hours === null) return "Not enough tickets";
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  return hours < 48 ? `${Math.round(hours)}h` : `${Math.round(hours / 24)}d`;
}

function Figures({ title, rows }: { title: string; rows: [string, string | number][] }) {
  return (
    <section>
      <h3 className="hc-heading mb-2 text-sm">{title}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className="hc-mono text-right">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function TicketHealthFigures({ health }: { health: TicketHealth }) {
  const hour = (value: number) => `${String(value).padStart(2, "0")}:00`;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-3">
        <Figures
          title={`Opened in the last ${HEALTH_DAYS} days`}
          rows={[
            ["Tickets", health.opened],
            ["Helper replied", health.outcome.replied],
            ["Closed with no helper reply", health.outcome.closedUnanswered],
            ["Still open, no reply", health.outcome.waiting],
            ["Median first helper reply", hoursText(health.replyHours)],
            ["Median time to close", hoursText(health.closeHours)],
          ]}
        />
        <Figures title="Unanswered now, by age" rows={health.unanswered.map((row) => [row.label, row.count])} />
        <Figures title="Busiest hours (UTC)" rows={health.busiest.length > 0 ? health.busiest.map((row) => [hour(row.hour), row.count]) : [["No tickets yet", "-"]]} />
      </div>
      <Muted className="text-xs">Replies sent by the bot and macros are not stored as messages, so they are not counted.</Muted>
    </div>
  );
}
