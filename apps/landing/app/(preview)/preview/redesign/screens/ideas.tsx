import { IdeaBoard } from "@/app/_components/platform/IdeaBoard";
import type { IdeaRow } from "@/lib/platform/ideas-data";
import { PreviewShell } from "./shell";

const idea = (id: string, day: string, authorHandle: string, title: string, body: string, up: number, down: number, rest: Partial<IdeaRow> = {}): IdeaRow => ({
  id, authorId: authorHandle, authorHandle, title, body, status: "open", createdAt: new Date(`2026-12-${day}T12:00:00Z`), up, down, score: up - down, myVote: 0, applied: false, ...rest,
});

const IDEAS: IdeaRow[] = [
  idea("bus-board", "26", "juniper", "A bus board for the kitchen", "An e-paper screen by the door that shows the next three buses and nothing else. I can do the case and the wiring. I would like someone who has read a transit feed before, because the one here changes its shape every few months and I keep breaking my parser.", 6, 1, { myVote: 1 }),
  idea("drill-log", "24", "drillbit", "One format for drill logs", "Every rig I build writes its depth log a different way. I want one small format and a viewer for it.", 3, 0),
  idea("quiet-ci", "21", "moss", "Tests that only speak up when something changed", "Run the suite on every push and stay silent unless a result is different from last time. Looking for someone who knows test runners.", 4, 2, { applied: true }),
  idea("knob", "18", "pika-pike", "A knob for the terminal", "A USB dial that scrolls logs. Turn to move, press to follow the end.", 1, 0),
];

export default function IdeasScreen() {
  return (
    <PreviewShell current="/dashboard/explore">
      <IdeaBoard ideas={IDEAS} viewerId="drillbit" openCount={1} status="open" sort="new" query="" />
    </PreviewShell>
  );
}
