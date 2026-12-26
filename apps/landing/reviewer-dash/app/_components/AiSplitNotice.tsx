import { Badge, Muted } from "@/reviewer-dash/app/_ui/ui";

// Pixl shows the time check's human and AI split beside the commits, with how much should come off. Read by reviewers only.
export type AiSplit = {
  humanSeconds: number;
  aiSeconds: number;
  claimed: number;
  /** null when no cut is suggested. */
  suggested: number | null;
  team: boolean;
};

const hours = (seconds: number): number => Math.round(seconds / 360) / 10;

export function AiSplitNotice({ split }: { split: AiSplit | null }) {
  const all = split ? split.humanSeconds + split.aiSeconds : 0;
  if (!split || all <= 0) return <Muted className="block px-4 pt-2 text-xs">AI check: no result.</Muted>;
  const percent = Math.round((split.aiSeconds / all) * 100);
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-2">
      <Badge tone={split.aiSeconds > 0 ? "warning" : undefined}>{percent}% AI</Badge>
      <Muted className="text-xs">
        {hours(split.humanSeconds)}h human, {hours(split.aiSeconds)}h AI
        {split.suggested !== null
          ? ` · take off ${Math.round((split.claimed - split.suggested) * 10) / 10}h`
          : split.aiSeconds > 0 && split.team
            ? " · no cut for teams: only the owner's time is checked"
            : ""}
      </Muted>
    </div>
  );
}
