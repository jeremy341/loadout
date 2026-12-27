import Link from "next/link";
import type { ReactNode } from "react";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { databaseConfigured } from "@/lib/platform/db";
import { loadChartMarks } from "@/lib/platform/program-markers";
import { loadProgramStats, STAT_WINDOWS, statRange, type StatRange } from "@/lib/platform/program-stats";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import { Button, Input, LinkTabs, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { rangeLabel } from "./charts/tips";
import { Overview } from "./Overview";
import { rangeHref as href } from "./tabs/Blank";
import Builders from "./tabs/Builders";
import Hours from "./tabs/Hours";
import Reviews from "./tabs/Reviews";
import Shop from "./tabs/Shop";
import Tracks from "./tabs/Tracks";
import "./program-stats.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Program stats" };

const TABS: { key: string; label: string; render: (range: StatRange) => ReactNode | Promise<ReactNode> }[] = [
  { key: "overview", label: "Overview", render: async (range) => {
    const [stats, marks] = await Promise.all([loadProgramStats(range.days, range.end), loadChartMarks(range.from, range.to, range.clock)]);
    return <Overview range={range} stats={stats} marks={marks} />;
  } },
  { key: "tracks", label: "Tracks", render: (range) => <Tracks range={range} /> },
  { key: "reviews", label: "Reviews", render: (range) => <Reviews range={range} /> },
  { key: "hours", label: "Hours", render: (range) => <Hours range={range} /> },
  { key: "builders", label: "Builders", render: (range) => <Builders range={range} /> },
  { key: "shop", label: "Shop", render: (range) => <Shop range={range} /> },
];

export default async function ProgramStatsPage({ searchParams }: { searchParams: Promise<{ days?: string | string[]; from?: string | string[]; to?: string | string[]; tab?: string | string[] }> }) {
  await requirePage("owner");
  if (!databaseConfigured()) return <NotAvailableYet>Program stats are counted from the database, and no database is connected.</NotAvailableYet>;
  const query = await searchParams;
  const range = statRange(query);
  const tab = TABS.find((entry) => entry.key === query.tab) ?? TABS[0]!;
  const today = range.clock.toISOString().slice(0, 10);

  return (
    <div className="ps-page ps-flow">
      <PageHeader
        title="Program stats"
        actions={
          <div className="ps-ranges">
            <nav className="hc-segmented" aria-label="Range">
              <SlidingPill id="program-stats-range" />
              {STAT_WINDOWS.map((n) => (
                <Link
                  key={n}
                  href={href({ days: n, from: "", to: "", custom: false }, tab.key)}
                  aria-current={!range.custom && n === range.days ? "page" : undefined}
                  className="hc-segmented-item inline-flex items-center justify-center px-3"
                >
                  {n === 1 ? "Today" : `${n} days`}
                </Link>
              ))}
            </nav>
            {/* A plain GET form, so the range is in the address and it works without scripts. The key shuts it on a new range. */}
            <details className="ps-range" key={`${range.from}:${range.to}:${tab.key}`}>
              <summary data-active={range.custom || undefined}>{range.custom ? rangeLabel(range.from, range.to, today.slice(0, 4)) : "Custom"}</summary>
              <form method="get">
                {tab.key !== "overview" && <input type="hidden" name="tab" value={tab.key} />}
                <label className="hc-label">
                  From
                  <Input type="date" name="from" defaultValue={range.from} max={today} required />
                </label>
                <label className="hc-label">
                  To
                  <Input type="date" name="to" defaultValue={range.to} max={today} required />
                </label>
                <Button type="submit" size="sm">
                  Show
                </Button>
              </form>
            </details>
          </div>
        }
      />
      <LinkTabs active={tab.key} tabs={TABS.map((entry) => ({ key: entry.key, href: href(range, entry.key), label: entry.label }))} />
      {await tab.render(range)}
    </div>
  );
}
