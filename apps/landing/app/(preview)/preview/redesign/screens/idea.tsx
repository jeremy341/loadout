import { IdeaPageView } from "@/app/_components/platform/IdeaPageView";
import type { IdeaDetail } from "@/lib/platform/ideas-view-data";
import { PreviewShell } from "./shell";

const IDEA: IdeaDetail = {
  id: "bus-board",
  authorId: "juniper",
  authorHandle: "juniper",
  title: "A bus board for the kitchen",
  body: "An e-paper screen by the door that shows the next three buses and nothing else.\n\nI can do the case and the wiring. I would like someone who has read a transit feed before, because the one here changes its shape every few months and I keep breaking my parser.\n\nIt should run for a month on one charge, so it wakes up, asks once, draws and goes back to sleep.",
  status: "open",
  createdAt: new Date("2026-12-26T12:00:00Z"),
  up: 6,
  down: 1,
  score: 5,
  myVote: 1,
  applied: false,
};

export default function IdeaScreen() {
  return (
    <PreviewShell current="/dashboard/explore">
      <IdeaPageView idea={IDEA} own={false} applications={[]} />
    </PreviewShell>
  );
}
