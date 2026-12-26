import { Muted } from "@/reviewer-dash/app/_ui/ui";

// Pixl shows the time check's human and AI split beside the commits. A solo ship has one line here; a team ship shows the same
// figures inside its person picker. Read by reviewers only. The percentage and the hours it is made of are tracked (Hackatime)
// time; "take off" is hours claimed.
export type AiSplit = {
  humanSeconds: number;
  aiSeconds: number;
  /** Hours to take off the claim, or null when no cut is suggested. */
  off: number | null;
  /** A team ship only. percent is null for someone the check did not see. */
  people?: { personId: string; percent: number | null; off: number }[];
};

const hours = (seconds: number): number => Math.round(seconds / 360) / 10;

export const aiPercent = (split: AiSplit): number => Math.round((split.aiSeconds / (split.humanSeconds + split.aiSeconds || 1)) * 100);

export const trackedSplit = (split: AiSplit): string => `Tracked: ${hours(split.humanSeconds)}h human, ${hours(split.aiSeconds)}h AI`;

export function AiSplitNotice({ split }: { split: AiSplit | null }) {
  if (!split || split.humanSeconds + split.aiSeconds <= 0) return <Muted className="block px-4 pt-2 text-xs">AI check: no result.</Muted>;
  return (
    <p className="rv-ai" data-ai={split.aiSeconds > 0 ? "" : undefined}>
      <strong className="rv-ai-mark">{aiPercent(split)}% AI</strong>
      <span>{trackedSplit(split)}</span>
      {split.off !== null && <strong>Take off {split.off}h</strong>}
    </p>
  );
}
