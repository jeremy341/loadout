import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { HomeNextStep } from "@/app/_components/platform/home/HomeNextStep";
import { HomeGoal, HomeLatest, HomeProjects, HomeTracks } from "@/app/_components/platform/home/HomeSheets";
import "@/app/_components/platform/home/home.css";
import { eraPreviewFor, type EraSummary } from "@/lib/platform/community";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { homeOverview, homeSummary } from "@/lib/platform/home-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Home - LOADOUT" };

// The home page (.ulpi/design/platform-layout-home-project-shop.md): a greeting, the next step beside the saved item being worked
// towards, the four track levels, the other projects and the latest activity. The Ore balance is the top bar chip.
export default async function DashboardHome() {
  // Signed out, the shell layout shows the sign-in prompt instead of this page.
  const viewer = await requireViewer();
  const [{ handle, pending, tracks, goal }, { others, total, entries }, currentEra] = await Promise.all([
    homeSummary(viewer.id),
    homeOverview(viewer.id),
    readCurrentEraPoints(viewer.id),
  ]);
  const live: EraSummary | null = currentEra
    ? { name: currentEra.era.name, points: currentEra.calculation.totalPoints, threshold: currentEra.era.targetPoints, ready: currentEra.calculation.readyToAdvance, targetProvisional: currentEra.era.targetIsProvisional }
    : null;
  const era = live ?? eraPreviewFor();

  return (
    <div className="pf-home">
      {handle ? <PageHeader title="Glück auf," accent={`${handle}.`} /> : <PageHeader title="Glück auf." />}

      <div className="pf-home-lead">
        {/* The next step reads the journal and the README, so it loads on its own. The boundary is here and not in a loading.tsx,
            which would also stand in for every other page under the shell. */}
        <Suspense fallback={<div aria-busy="true"><Skeleton shape="card" label="Loading your next step" /></div>}>
          <HomeNextStep viewer={viewer} />
        </Suspense>
        <HomeGoal goal={goal} pending={pending} />
      </div>

      <HomeTracks tracks={tracks} />

      <div className="pf-home-pair">
        <HomeProjects others={others} total={total} />
        <HomeLatest era={era} sample={!live && era !== null} entries={entries} />
      </div>
    </div>
  );
}
