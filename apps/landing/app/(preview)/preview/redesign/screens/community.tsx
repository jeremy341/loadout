import { CommunityView } from "@/app/_components/platform/community/CommunityView";
import { SAMPLE_ERA } from "@/lib/platform/community";
import type { GoalRow, NewsRow } from "@/lib/platform/community-data";
import { sampleEvents } from "./community-sample";
import { PreviewShell } from "./shell";

const GOALS: GoalRow[] = [
  {
    id: "ships", key: "ships", title: "Fifty projects shipped", body: "Every project that ships for the first time counts once.", current: 31, target: 50, endsAt: new Date("2027-02-28T00:00:00Z"), closedAt: null,
    metric: "ships", track: null, startsAt: null, levels: [{ id: "l1", threshold: 25, reward: "A sticker sheet drawn by the community" }, { id: "l2", threshold: 50, reward: "A longer bench night" }],
  },
  { id: "hardware", key: "hardware", title: "Three hundred hours of hardware", body: "Approved hours on Hardware projects, from everyone together.", current: 118, target: 300, endsAt: null, closedAt: null, metric: "approved_hours", track: "Hardware", startsAt: null, levels: [] },
];

const NEWS: NewsRow[] = [
  { id: "n2", title: "Journal photos can have captions", body: "Add a line under each photo when you write an entry. It is read out by screen readers too.", authorHandle: "fernwire", publishedAt: new Date("2026-12-22T10:00:00Z"), authorId: "fernwire" },
  { id: "n1", title: "Bench night moves to the evening", body: "More of you can make it after school, so the next one starts at 18:00 UTC.", authorHandle: null, publishedAt: new Date("2026-12-15T10:00:00Z"), authorId: "team" },
];

export default function CommunityScreen() {
  return (
    <PreviewShell current="/dashboard/community">
      <CommunityView
        era={SAMPLE_ERA}
        sample
        yours={38}
        latest={[{ id: "shaftfs", title: "shaftfs", handle: "drillbit", points: 28 }, { id: "orbit-sim", title: "Orbit Sim", handle: "moss", points: 16 }, { id: "lintern", title: "Lintern", handle: "pika-pike", points: 9 }]}
        next={sampleEvents(new Date())[0]}
        goals={GOALS}
        news={NEWS}
      />
    </PreviewShell>
  );
}
