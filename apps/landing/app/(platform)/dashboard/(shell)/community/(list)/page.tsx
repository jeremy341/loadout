import type { Metadata } from "next";
import { CommunityView } from "@/app/_components/platform/community/CommunityView";
import { ERA_GOAL_KEY, eraPreviewFor, eventStatus, type EraSummary } from "@/lib/platform/community";
import { eraContributions, listEvents, listGoals, listNews } from "@/lib/platform/community-data";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Community - LOADOUT" };

// This Era, the front of Community: reads the Era, the events, the goals and the two latest notes; CommunityView draws them.
export default async function CommunityPage() {
  const viewer = await requireViewer();
  const [events, goals, news, currentEra] = await Promise.all([
    listEvents(viewer.id),
    listGoals(),
    listNews(2),
    readCurrentEraPoints(viewer.id),
  ]);
  const liveState: EraSummary | null = currentEra
    ? {
        name: currentEra.era.name,
        points: currentEra.calculation.totalPoints,
        threshold: currentEra.era.targetPoints,
        ready: currentEra.calculation.readyToAdvance,
        targetProvisional: currentEra.era.targetIsProvisional,
      }
    : null;
  const era = liveState ?? eraPreviewFor();
  const sample = currentEra === null && era !== null;
  const contributions = currentEra ?? (era ? await eraContributions(viewer.id) : { yours: 0, latest: [] });
  const next = events.find((event) => {
    const status = eventStatus({ startsAt: event.startsAt, endsAt: event.endsAt, stoppedAt: null });
    return status === "upcoming" || status === "live";
  });

  return (
    <CommunityView
      era={era}
      sample={sample}
      yours={contributions.yours}
      latest={contributions.latest}
      next={next ?? null}
      goals={goals.filter((goal) => goal.key !== ERA_GOAL_KEY)}
      news={news}
    />
  );
}
