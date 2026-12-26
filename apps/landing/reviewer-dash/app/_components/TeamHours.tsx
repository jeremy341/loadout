import { Input, Muted } from "@/reviewer-dash/app/_ui/ui";
import { round1 } from "@/reviewer-dash/lib/hours";

// One person on a team ship: the hours they claim, what their entries keep now, and the most a box can give back.
export interface PersonHours {
  personId: string;
  name: string;
  claimed: number;
  hours: number;
  most: number;
  /** What the AI box opens with: the earlier pass's figure, or the time check's. */
  aiStart?: number;
  /** The time check's figure, shown while the AI box is empty. */
  aiCheck?: number;
}

/** What an empty AI box says: the time check's hours, or that there is none. */
export const aiPlaceholder = (check: number | undefined): string => (check === undefined ? "no check" : `AI: ${check}h`);

/** What is typed in one person's boxes. */
export type PersonValue = { ai: string; credit: string };

export const personCreditOf = (person: PersonHours, value: PersonValue): number => round1(Math.min(person.most, Math.max(0, Number(value.credit) || 0)));
export const personAiOf = (person: PersonHours, value: PersonValue): number => round1(Math.min(person.claimed, Math.max(0, Number(value.ai) || 0)));

// Each person's AI hours and hours to credit, and the ship total they add up to.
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
      <span className="text-sm font-bold">AI hours</span>
      <span className="text-sm font-bold">To credit</span>
      {people.map((person) => (
        <div key={person.personId} className="rv-team-row">
          <span className="min-w-0 text-sm">
            {person.name}
            <Muted className="block text-xs">{person.claimed}h claimed</Muted>
          </span>
          <Input
            type="number"
            name={`personAi:${person.personId}`}
            aria-label={`${person.name}'s AI hours`}
            min={0}
            max={person.claimed}
            step="0.1"
            placeholder={aiPlaceholder(person.aiCheck)}
            value={values[person.personId]?.ai ?? ""}
            onChange={(e) => onAi(person, e.target.value)}
            onBlur={() => onDone(person)}
          />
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
        </div>
      ))}
      <span className="rv-team-total text-sm font-bold">Total to credit</span>
      <output className="rv-team-total text-sm font-bold tabular-nums">{total}h</output>
      <Muted className="rv-team-note text-xs">AI hours count one third.</Muted>
    </div>
  );
}
