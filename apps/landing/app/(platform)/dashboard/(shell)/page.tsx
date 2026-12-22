import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { HomeNextStep } from "@/app/_components/platform/home/HomeNextStep";
import { HomeGoal, HomeOre, HomeTracks } from "@/app/_components/platform/home/HomeSheets";
import "@/app/_components/platform/home/home.css";
import { homeSummary } from "@/lib/platform/home-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Home - LOADOUT" };

// The home page (owner, 21 Dec 2026): a greeting, the next step, Ore, the saved item being worked towards and the four track levels.
export default async function DashboardHome() {
  // Signed out, the shell layout shows the sign-in prompt instead of this page.
  const viewer = await requireViewer();
  const { handle, ore, pending, tracks, goal } = await homeSummary(viewer.id);

  return (
    <div className="pf-home">
      {handle ? <PageHeader title="Glück auf," accent={`${handle}.`} /> : <PageHeader title="Glück auf." />}

      {/* The next step reads the journal and the README, so it loads on its own. The boundary is here and not in a loading.tsx,
          which would also stand in for every other page under the shell. */}
      <Suspense fallback={<div aria-busy="true"><Skeleton shape="card" label="Loading your next step" /></div>}>
        <HomeNextStep viewer={viewer} />
      </Suspense>

      <div className="pf-home-pair">
        <HomeOre confirmed={ore} pending={pending} />
        <HomeGoal goal={goal} />
      </div>

      <HomeTracks tracks={tracks} />
    </div>
  );
}
