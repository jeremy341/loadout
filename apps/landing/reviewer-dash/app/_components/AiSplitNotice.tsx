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
  if (!split || all <= 0) return <Muted className="block px-4 pt-3 text-sm">AI time check: no result for this ship.</Muted>;
  const percent = Math.round((split.aiSeconds / all) * 100);
  return (
    <div className="px-4 pt-3">
      <Callout tone={split.aiSeconds > 0 ? "warning" : "info"} icon={split.aiSeconds > 0 ? "important" : "checkmark"}>
        AI time check: {hours(split.humanSeconds)}h by a person, {hours(split.aiSeconds)}h AI-assisted ({percent}% AI).{" "}
        {split.suggested !== null
          ? `AI hours count one third, so take off ${Math.round((split.claimed - split.suggested) * 10) / 10}h: ${split.claimed}h becomes ${split.suggested}h.`
          : split.aiSeconds <= 0
            ? "Nothing to take off."
            : split.team
              ? "No cut is suggested on a team ship: the check reads the owner's time only."
              : "No cut is suggested."}
      </Callout>
    </div>
  );
}
