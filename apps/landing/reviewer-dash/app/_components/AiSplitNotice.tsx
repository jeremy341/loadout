import { Muted } from "@/reviewer-dash/app/_ui/ui";

// Pixl shows the time check's human and AI split beside the commits. Here it is its own pill, with one for each person on a team.
// Read by reviewers only. The percentage and the hours it is made of are tracked (Hackatime) time; "take off" is hours claimed.
export type AiSplit = {
  humanSeconds: number;
  aiSeconds: number;
  /** Hours to take off the claim, or null when no cut is suggested. */
  off: number | null;
  /** A team ship only. percent is null for someone the check did not see. */
  people?: { name: string; percent: number | null; off: number }[];
};

const hours = (seconds: number): number => Math.round(seconds / 360) / 10;

export function AiSplitNotice({ split }: { split: AiSplit | null }) {
  const all = split ? split.humanSeconds + split.aiSeconds : 0;
  if (!split || all <= 0) return <Muted className="block px-4 pt-2 text-xs">AI check: no result.</Muted>;
  const percent = Math.round((split.aiSeconds / all) * 100);
  return (
    <div className="rv-ai" data-ai={split.aiSeconds > 0 ? "" : undefined}>
      <p className="rv-ai-pill">
        <strong className="rv-ai-percent">{percent}% AI</strong>
        <span>
          Tracked: {hours(split.humanSeconds)}h human, {hours(split.aiSeconds)}h AI
        </span>
        {split.off !== null && <strong>Take off {split.off}h</strong>}
      </p>
      {split.people && (
        <ul className="rv-ai-people" aria-label="AI share per person">
          {split.people.map((person) => (
            <li key={person.name} className="rv-ai-person" data-ai={person.percent ? "" : undefined}>
              <span>{person.name}</span>
              <strong>{person.percent === null ? "not checked" : `${person.percent}% AI`}</strong>
              {person.off > 0 && <span>take off {person.off}h</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
