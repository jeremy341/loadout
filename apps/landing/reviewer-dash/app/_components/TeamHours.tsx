import { Button, Input, Muted } from "@/reviewer-dash/app/_ui/ui";
import { personCredit } from "@/reviewer-dash/lib/aiSuggestion";
import { round1 } from "@/reviewer-dash/lib/hours";

// One person on a team ship: the hours they claim, what their entries keep now, and the most a box can give back.
export interface PersonHours {
  personId: string;
  name: string;
  claimed: number;
  hours: number;
  most: number;
  /** The AI hours the boxes open with: the earlier pass's figure, or the time check's. */
  aiStart?: number;
  /** The time check's figure, so an undone cut can be put back. */
  aiCheck?: number;
}

/** One person's AI hours (set by the cut, not typed) and hours to credit. */
export type PersonValue = { ai: string; credit: string };

export const personCreditOf = (person: PersonHours, value: PersonValue): number => round1(Math.min(person.most, Math.max(0, Number(value.credit) || 0)));
export const personAiOf = (person: PersonHours, value: PersonValue): number => round1(Math.min(person.claimed, Math.max(0, Number(value.ai) || 0)));

/** What the time check found and what it takes off, with one click to undo that or to do it. Nothing to say when no AI time was found. */
export function OverlapLine({ off, where, applied, ours, onSet }: {
  /** The hours another approval covered. */
  off: number;
  where: string;
  applied: boolean;
  /** The box holds a figure worked out here, not one the reviewer typed. */
  ours: boolean;
  onSet: (on: boolean) => void;
}) {
  return (
    <div className="rv-cut" data-applied={(applied && ours) || undefined}>
      <span>
        {applied && ours ? <strong>Auto-deflated {off}h: </strong> : `${off}h `}already approved in {where}.
      </span>
      {ours && (
        <Button type="button" variant="outline" size="sm" onClick={() => onSet(!applied)}>
          {applied ? "Undo" : `Deflate ${off}h`}
        </Button>
      )}
    </div>
  );
}

export function AiCutLine({ claimed, aiHours, available, credit, most, onSet }: {
  /** The new journal hours the share applies to. */
  claimed: number;
  /** The AI hours in force: 0 once the cut is undone. */
  aiHours: number;
  /** The AI hours the time check (or the earlier pass) found. */
  available: number;
  credit: number;
  most: number;
  onSet: (aiHours: number) => void;
}) {
  if (available <= 0 || claimed <= 0) return null;
  const share = Math.round(((aiHours || available) / claimed) * 100);
  const cut = personCredit(claimed, aiHours || available, most);
  const applied = aiHours > 0 && Math.abs(credit - cut) < 0.05;
  const full = round1(Math.min(most, claimed));
  const off = round1(Math.max(0, full - cut));
  // The button only switches between the two figures it knows: the full hours and the cut ones. Any other figure is the
  // reviewer's own, which may already allow for the AI time, so nothing is offered over it.
  const undone = Math.abs(credit - full) < 0.05;
  return (
    <div className="rv-cut" data-applied={applied || undefined}>
      <span>
        {applied && <strong>Auto-deflated {off}h. </strong>}
        Hackatime reports {share}% AI.
      </span>
      {(applied || undone) && (
        <Button type="button" variant="outline" size="sm" onClick={() => onSet(applied ? 0 : aiHours || available)}>
          {applied ? "Undo" : `Deflate ${off}h`}
        </Button>
      )}
    </div>
  );
}

// Each person's hours to credit, with their AI cut, and the ship total they add up to.
export function TeamHours({
  people,
  values,
  total,
  onAi,
  onCredit,
  onDone,
}: {
  people: readonly PersonHours[];
  values: Record<string, PersonValue>;
  total: number;
  onAi: (person: PersonHours, raw: string) => void;
  onCredit: (person: PersonHours, raw: string) => void;
  onDone: (person: PersonHours) => void;
}) {
  return (
    <div className="rv-team-hours">
      <span className="text-sm font-bold">Person</span>
      <span className="text-sm font-bold">To credit</span>
      {people.map((person) => (
        <div key={person.personId} className="rv-team-row">
          <span className="min-w-0 text-sm">{person.name}</span>
          <input type="hidden" name={`personAi:${person.personId}`} value={values[person.personId]?.ai ?? ""} />
          <Input
            type="number"
            name={`personHours:${person.personId}`}
            aria-label={`${person.name}'s hours to credit`}
            min={0}
            max={person.most}
            step="0.1"
            value={values[person.personId]?.credit ?? ""}
            onChange={(e) => onCredit(person, e.target.value)}
            onBlur={() => onDone(person)}
          />
          <div className="rv-team-note">
            <AiCutLine
              claimed={person.claimed}
              aiHours={personAiOf(person, values[person.personId] ?? { ai: "", credit: "" })}
              available={Math.min(person.claimed, person.aiCheck || person.aiStart || 0)}
              credit={personCreditOf(person, values[person.personId] ?? { ai: "", credit: "" })}
              most={person.most}
              onSet={(ai) => onAi(person, String(ai))}
            />
          </div>
        </div>
      ))}
      <span className="rv-team-total text-sm font-bold">Total to credit</span>
      <output className="rv-team-total text-sm font-bold tabular-nums">{total}h</output>
      <Muted className="rv-team-note text-xs">AI hours count one third.</Muted>
    </div>
  );
}
