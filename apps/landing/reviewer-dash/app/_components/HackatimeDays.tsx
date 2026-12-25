"use client";

// Coded time per day (or per week over a long range) from the stored daily rows, with flagged days drawn apart. The table below holds
// every value, so the chart itself is hidden from assistive technology.
import { useId } from "react";
import { useReducedMotion } from "motion/react";
import { BarChart } from "@/reviewer-dash/components/charts/bar-chart";
import { Bar } from "@/reviewer-dash/components/charts/bar";
import { BarXAxis } from "@/reviewer-dash/components/charts/bar-x-axis";
import { Grid } from "@/reviewer-dash/components/charts/grid";
import { YAxis } from "@/reviewer-dash/components/charts/y-axis";
import { ChartTooltip } from "@/reviewer-dash/components/charts/tooltip/chart-tooltip";
import { Badge, Details, formatDate, Muted, Table } from "@/reviewer-dash/app/_ui/ui";
import { dateLabel } from "@/reviewer-dash/lib/bklitDates";
import { codingBars, type CodingBar } from "@/reviewer-dash/lib/hackatimeCharts";
import { formatSeconds, type HackatimeDayEvidence, type HackatimeFlag } from "@/reviewer-dash/lib/hackatimeEvidence";
import { BKLIT_THEME } from "./bklitTheme";

export const FLAG_LABEL: Record<HackatimeFlag["kind"], string> = {
  suspicious: "High day compared with recent activity",
  capped: "Daily time cap applied",
  overlap: "Overlapping Hackatime projects mapped here",
};

const PLAIN = "var(--chart-1)";
const FLAGGED = "var(--st-warn)";

// Stripes as well as a colour, so a flagged day stands out without it. The name holds "Pattern" so the chart hoists it into its svg.
function FlaggedPattern({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" style={{ fill: "var(--surface)" }} />
        <line x1="0" y1="0" x2="0" y2="6" style={{ stroke: FLAGGED, strokeWidth: 7 }} />
      </pattern>
    </defs>
  );
}

function FlaggedSwatch({ id }: { id: string }) {
  return (
    <svg width="12" height="12" className="shrink-0 rounded-[3px]" aria-hidden="true">
      <FlaggedPattern id={`${id}-sw`} />
      <rect width="12" height="12" fill={`url(#${id}-sw)`} />
    </svg>
  );
}

// The tooltip is already titled with the bar's own date.
const barName = (bar: CodingBar, unit: "day" | "week"): string => (unit === "day" ? "Coded time" : `Week of ${dateLabel(bar.start)}`);

export function HackatimeDays({ days, windowLabel }: { days: HackatimeDayEvidence[]; windowLabel: string }) {
  const reduced = useReducedMotion();
  const id = `hkd${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { unit, bars } = codingBars(days);
  const flagged = days.filter((row) => row.flags.length > 0);
  // The name is the band's key, so past a year of weeks it carries the year: two bars must not share a "Nov 3".
  const rows = bars.map((bar) => ({
    name: bars.length > 52 ? formatDate(bar.start) : dateLabel(bar.start),
    label: barName(bar, unit),
    plain: (bar.seconds - bar.flaggedSeconds) / 3600,
    flagged: bar.flaggedSeconds / 3600,
    seconds: bar.seconds,
    flaggedSeconds: bar.flaggedSeconds,
  }));

  return (
    <section aria-label="Coded time by day">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="hc-eyebrow">
          By {unit} {windowLabel}
        </p>
        {flagged.length > 0 && (
          <p className="hc-caption flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="flex items-center gap-1.5">
              <span className="size-3 shrink-0 rounded-[3px]" style={{ background: PLAIN }} aria-hidden="true" /> Coded time
            </span>
            <span className="flex items-center gap-1.5">
              <FlaggedSwatch id={id} /> Flagged day
            </span>
          </p>
        )}
      </div>
      {rows.length > 1 && (
        <div className="h-[200px] w-full min-w-0 overflow-hidden" style={BKLIT_THEME} aria-hidden="true">
          <BarChart data={rows} xDataKey="name" stacked aspectRatio="auto" className="h-full" animationDuration={reduced ? 0 : 650} margin={{ top: 14, right: 16, bottom: 32, left: 44 }}>
            <FlaggedPattern id={id} />
            <Grid horizontal numTicksRows={4} />
            <Bar dataKey="plain" fill={PLAIN} animate={!reduced} lineCap={2} />
            <Bar dataKey="flagged" fill={`url(#${id})`} stroke={FLAGGED} animate={!reduced} lineCap={2} />
            <BarXAxis maxLabels={5} />
            <YAxis numTicks={4} formatValue={(hours) => `${Number(hours.toFixed(1))}h`} />
            <ChartTooltip
              rows={(point) => [
                { label: String(point.label), value: formatSeconds(Number(point.seconds) || 0), color: PLAIN },
                ...(Number(point.flaggedSeconds) > 0 ? [{ label: "On flagged days", value: formatSeconds(Number(point.flaggedSeconds)), color: FLAGGED }] : []),
              ]}
            />
          </BarChart>
        </div>
      )}
      {flagged.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2" aria-label="Flagged days">
          {flagged.map((row) => (
            <li key={row.day} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <time dateTime={row.day} className="hc-mono">{row.day}</time>
              <span className="hc-mono">{formatSeconds(row.seconds)}</span>
              {row.flags.map((flag) => <Badge key={flag.kind} tone="warning">{FLAG_LABEL[flag.kind]}</Badge>)}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        <Details summary={<>Day by day <Muted className="text-xs font-normal">{days.length} {days.length === 1 ? "day" : "days"}</Muted></>} open={rows.length <= 1}>
          <div className="max-h-72 overflow-y-auto">
            <Table headers={["Day (UTC)", "Coded", "To check"]}>
              {[...days].reverse().map((row) => (
                <tr key={row.day}>
                  <td><time dateTime={row.day} className="hc-mono">{row.day}</time></td>
                  <td className="hc-mono">{formatSeconds(row.seconds)}</td>
                  <td>{row.flags.map((flag) => FLAG_LABEL[flag.kind]).join(", ") || "-"}</td>
                </tr>
              ))}
            </Table>
          </div>
        </Details>
      </div>
    </section>
  );
}
