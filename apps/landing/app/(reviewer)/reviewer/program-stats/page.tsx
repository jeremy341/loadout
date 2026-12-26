import Link from "next/link";
import type { ReactNode } from "react";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { databaseConfigured } from "@/lib/platform/db";
import { loadProgramStats, STAT_WINDOWS, statWindow, type StatWindow } from "@/lib/platform/program-stats";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import { LinkTabs, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { Overview } from "./Overview";
import Builders from "./tabs/Builders";
import Hours from "./tabs/Hours";
import Reviews from "./tabs/Reviews";
import Shop from "./tabs/Shop";
import Tracks from "./tabs/Tracks";
import "./program-stats.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Program stats" };

const overview = async ({ days }: { days: StatWindow }) => <Overview stats={await loadProgramStats(days)} />;

const TABS: { key: string; label: string; render: (days: StatWindow) => ReactNode | Promise<ReactNode> }[] = [
  { key: "overview", label: "Overview", render: (days) => overview({ days }) },
  { key: "tracks", label: "Tracks", render: (days) => <Tracks days={days} /> },
  { key: "reviews", label: "Reviews", render: (days) => <Reviews days={days} /> },
  { key: "hours", label: "Hours", render: (days) => <Hours days={days} /> },
  { key: "builders", label: "Builders", render: (days) => <Builders days={days} /> },
  { key: "shop", label: "Shop", render: (days) => <Shop days={days} /> },
];

const href = (days: number, tab: string) => `/program-stats?days=${days}${tab === "overview" ? "" : `&tab=${tab}`}`;

export default async function ProgramStatsPage({ searchParams }: { searchParams: Promise<{ days?: string | string[]; tab?: string | string[] }> }) {
  await requirePage("owner");
  if (!databaseConfigured()) return <NotAvailableYet>Program stats are counted from the database, and no database is connected.</NotAvailableYet>;
  const query = await searchParams;
  const days = statWindow(query.days);
  const tab = TABS.find((entry) => entry.key === query.tab) ?? TABS[0]!;

  return (
    <div className="ps-page">
      <PageHeader
        title="Program stats"
        actions={
          <nav className="hc-segmented" aria-label="Range">
            <SlidingPill id="program-stats-range" />
            {STAT_WINDOWS.map((n) => (
              <Link key={n} href={href(n, tab.key)} aria-current={n === days ? "page" : undefined} className="hc-segmented-item inline-flex items-center justify-center px-3">
                {n} days
              </Link>
            ))}
          </nav>
        }
      />
      <LinkTabs active={tab.key} tabs={TABS.map((entry) => ({ key: entry.key, href: href(days, entry.key), label: entry.label }))} />
      {await tab.render(days)}
    </div>
  );
}
