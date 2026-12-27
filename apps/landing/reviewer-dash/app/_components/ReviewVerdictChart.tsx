"use client";

import type { CSSProperties } from "react";
import Tabs from "@/reviewer-dash/app/_ui/Tabs";
import { Badge, EmptyState } from "@/reviewer-dash/app/_ui/ui";

export interface VerdictCounts {
  approved: number;
  firstPass: number;
  changes: number;
  rejected: number;
  banProposed: number;
}

export interface VerdictWindow {
  key: string;
  label: string;
  counts: VerdictCounts;
  /** Distinct reviewers who submitted a review in this window. */
  reviewers: number;
  /** Who they are and how many reviews each submitted, most active first. */
  reviewerList: { name: string; reviews: number }[];
}

// Each verdict has one fixed fill, reused across every time window so a bar always means the same verdict. The fills take the status
// colours and differ by pattern as well: solid, solid, diagonal stripes, dots. Every bar also carries its label and its count, so nothing
// depends on telling the fills apart.
const BUCKETS: { key: keyof VerdictCounts; label: string; fill: CSSProperties }[] = [
  { key: "approved", label: "Approved (final)", fill: { background: "var(--st-ok)" } },
  { key: "firstPass", label: "Approved (first pass)", fill: { background: "var(--chart-1)" } },
  {
    key: "changes",
    label: "Changes requested",
    fill: { background: "repeating-linear-gradient(135deg, var(--st-warn) 0 1.5px, transparent 1.5px 7px)", boxShadow: "inset 0 0 0 1px var(--st-warn)" },
  },
  { key: "banProposed", label: "Ban proposed", fill: { boxShadow: "inset 0 0 0 2px var(--st-err)" } },
  {
    key: "rejected",
    label: "Rejected",
    fill: { background: "radial-gradient(circle, var(--st-err) 1.3px, transparent 1.6px) 0 0 / 6px 6px", boxShadow: "inset 0 0 0 1px var(--st-err)" },
  },
];

function Figure({ value, label, title }: { value: string | number; label: string; title?: string }) {
  return (
    <div title={title}>
      <div className="hc-stat-value">{value}</div>
      <div className="hc-caption text-xs">{label}</div>
    </div>
  );
}

function WindowPanel({ w }: { w: VerdictWindow }) {
  const total = BUCKETS.reduce((s, b) => s + w.counts[b.key], 0);
  const max = Math.max(1, ...BUCKETS.map((b) => w.counts[b.key]));
  if (total === 0) {
    return <EmptyState title="No reviews in this window" icon="history" />;
  }
  return (
    <div className="flex flex-col gap-4 pt-4">
      <div className="hc-panel flex flex-wrap gap-8">
        <Figure
          value={w.reviewers}
          label={`reviewer${w.reviewers === 1 ? "" : "s"}`}
          title="Distinct reviewers who submitted a review in this window"
        />
        <Figure value={total} label={`review${total === 1 ? "" : "s"}`} />
        <Figure
          value={(total / Math.max(1, w.reviewers)).toFixed(1)}
          label="per reviewer"
          title="Reviews divided by reviewers"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {w.reviewerList.map((r, i) => (
          <Badge key={`${r.name}-${i}`} outline>
            {r.name} <span className="hc-muted">{r.reviews}</span>
          </Badge>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {BUCKETS.map((b) => {
          const count = w.counts[b.key];
          return (
            <div key={b.key} className="flex items-center gap-3" title={`${b.label}: ${count}`}>
              <div className="hc-caption w-28 shrink-0 text-right text-sm sm:w-44">{b.label}</div>
              <div className="h-6 min-w-0 flex-1 overflow-hidden rounded-md bg-[var(--sunken)] shadow-[inset_0_0_0_1px_var(--border)]">
                <div
                  className="h-full rounded-md transition-[width]"
                  style={{ width: `${Math.round((count / max) * 100)}%`, ...b.fill }}
                />
              </div>
              <div className="hc-mono w-10 shrink-0 text-right text-sm font-bold">{count}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ReviewVerdictChart({ windows }: { windows: VerdictWindow[] }) {
  return (
    <Tabs
      variant="segmented"
      tabs={windows.map((w) => ({ key: w.key, label: w.label, content: <WindowPanel w={w} /> }))}
    />
  );
}
