import { Callout, Muted } from "@/reviewer-dash/app/_ui/ui";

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
  if (!split || all <= 0) return <Muted className="block px-4 pt-3 text-sm">AI check: no result.</Muted>;
  const percent = Math.round((split.aiSeconds / all) * 100);
  return (
    <div className="px-4 pt-3">
      <Callout tone={split.aiSeconds > 0 ? "warning" : "info"} icon={split.aiSeconds > 0 ? "important" : "checkmark"}>
        AI check: {hours(split.humanSeconds)}h human, {hours(split.aiSeconds)}h AI ({percent}%).{" "}
        {split.suggested !== null
          ? `Take off ${Math.round((split.claimed - split.suggested) * 10) / 10}h: ${split.claimed}h → ${split.suggested}h.`
          : split.aiSeconds > 0 && split.team
            ? "No cut for teams: only the owner's time is checked."
            : "No cut suggested."}
      </Callout>
    </div>
  );
}
