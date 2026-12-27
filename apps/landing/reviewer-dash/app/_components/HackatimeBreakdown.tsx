"use client";

// Pixl's breakdown explorer: one donut for languages, editors, operating systems or machines, with a list that holds every value.
import { useEffect, useId, useState } from "react";
import { useReducedMotion } from "motion/react";
import { PieChart } from "@/reviewer-dash/components/charts/pie-chart";
import { PieSlice } from "@/reviewer-dash/components/charts/pie-slice";
import { PieCenter } from "@/reviewer-dash/components/charts/pie-center";
import { Badge } from "@/reviewer-dash/app/_ui/ui";
import { shareSlices, type ShareRow } from "@/reviewer-dash/lib/hackatimeCharts";
import { formatSeconds } from "@/reviewer-dash/lib/hackatimeEvidence";
import type { Insights } from "@/lib/platform/hackatime/review-evidence";
import { BKLIT_THEME } from "./bklitTheme";
import { ChartFillsPattern, FILL_COUNT, FillSwatch } from "./ChartFills";

const HERE = "This project";
const EVERYWHERE = "All Hackatime projects";
type Group = { key: string; label: string; scope: string; rows: readonly ShareRow[] };

export function breakdownGroups(data: Pick<Insights, "projectLanguages" | "languages" | "editors" | "operatingSystems" | "machines">): Group[] {
  const groups: Group[] = [
    { key: "project-languages", label: "Languages here", scope: HERE, rows: data.projectLanguages },
    { key: "languages", label: "All languages", scope: EVERYWHERE, rows: data.languages },
    { key: "editors", label: "Editors", scope: EVERYWHERE, rows: data.editors },
    { key: "systems", label: "Operating systems", scope: EVERYWHERE, rows: data.operatingSystems },
    { key: "machines", label: "Machines", scope: EVERYWHERE, rows: data.machines },
  ];
  return groups.filter((group) => shareSlices(group.rows).length > 0);
}

export function HackatimeBreakdown({ data }: { data: Parameters<typeof breakdownGroups>[0] }) {
  const reduced = useReducedMotion();
  const id = `hkb${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [selected, setSelected] = useState("");
  const [hovered, setHovered] = useState<number | null>(null);
  const groups = breakdownGroups(data);
  const active = groups.find((group) => group.key === selected) ?? groups[0];
  if (!active) return <p className="hc-caption text-sm">Hackatime gave no languages, editors or machines for this person.</p>;

  const slices = shareSlices(active.rows);
  return (
    <section aria-label="Hackatime time breakdown" style={BKLIT_THEME}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="hc-eyebrow">Where the time went</p>
        <Badge outline>{active.scope}</Badge>
      </div>
      {groups.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Choose a breakdown">
          {groups.map((group) => (
            <button
              key={group.key}
              type="button"
              aria-pressed={group.key === active.key}
              onClick={() => { setSelected(group.key); setHovered(null); }}
              className={`min-h-8 rounded-[var(--r-control)] border px-3 py-1 text-xs font-semibold ${group.key === active.key
                ? "border-[var(--control-border)] bg-[var(--surface-active)] text-[var(--text)]"
                : "border-[var(--border)] text-[var(--secondary)] hover:bg-[var(--surface-hover)]"}`}
            >
              {group.label}
            </button>
          ))}
        </div>
      )}
      <div className="grid min-w-0 items-center gap-4 sm:grid-cols-[184px_minmax(0,1fr)]">
        <div className="mx-auto size-[184px] shrink-0" aria-hidden="true">
          {mounted && (
            <PieChart key={active.key} data={slices.map((slice) => ({ ...slice, color: "var(--chart-1)" }))} size={184} innerRadius={57} padAngle={0.026} cornerRadius={4}
              hoveredIndex={hovered} onHoverChange={setHovered} enterTransition={{ duration: reduced ? 0 : 0.5 }}>
              <ChartFillsPattern id={id} />
              {slices.map((slice, index) => (
                <PieSlice key={slice.label} index={index} fill={`url(#${id}-${index % FILL_COUNT})`} animate={!reduced} hoverEffect={reduced ? "none" : "grow"} />
              ))}
              <PieCenter defaultLabel="Tracked time">
                {({ value, label }) => (
                  <div className="max-w-[95px] text-center">
                    <div className="text-lg font-bold leading-tight tabular-nums">{formatSeconds(value)}</div>
                    <div className="hc-caption mt-1 line-clamp-2 break-words text-xs leading-tight">{label}</div>
                  </div>
                )}
              </PieCenter>
            </PieChart>
          )}
        </div>
        <ul className="flex min-w-0 flex-col gap-1" aria-label={`${active.label}: share of time`}>
          {slices.map((slice, index) => (
            <li key={slice.label} className="flex items-center justify-between gap-3 rounded-[var(--r-tile)] px-2 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
              onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)}>
              <span className="flex min-w-0 items-center gap-2">
                <FillSwatch id={`${id}-${index}`} index={index} />
                <span className="min-w-0 break-words">{slice.label}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                <strong>{formatSeconds(slice.value)}</strong> <span className="hc-muted">{slice.percent.toFixed(1)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="hc-caption mt-3 text-xs">Reported by Hackatime. Not approved hours, and not a judgement of the ship.</p>
    </section>
  );
}
