// An update ship is a project shipped again after an approval. What was approved then is not paid again, so the desk shows what
// is new since. The boundary is the day of the last approval: that whole day counts as new, which errs in the builder's favour.
type Check = { status: string; detail: unknown };
type Split = { humanSeconds?: unknown; aiSeconds?: unknown };
type PersonSplit = Split & { personId?: unknown };

export function lastApprovalAt(audits: readonly { verdict: string; created_at: string }[]): string | null {
  const times = audits.filter((audit) => audit.verdict === "approved").map((audit) => audit.created_at);
  return times.length === 0 ? null : times.reduce((latest, at) => (at > latest ? at : latest));
}

export const secondsSince = (days: readonly { day: string; seconds: number }[], since: string): number =>
  days.filter((row) => row.day.slice(0, 10) >= since.slice(0, 10)).reduce((sum, row) => sum + row.seconds, 0);

const minus = (now: Split, then: Split | undefined) => ({
  humanSeconds: (Number(now.humanSeconds) || 0) - (Number(then?.humanSeconds) || 0),
  aiSeconds: (Number(now.aiSeconds) || 0) - (Number(then?.aiSeconds) || 0),
});
const whole = (split: { humanSeconds: number; aiSeconds: number }) => split.humanSeconds >= 0 && split.aiSeconds >= 0;

/** The time check for the new work only: its totals less those at the last approval. Totals that went down (a project was
 * unmapped, or the service recounted) can't be split, so those figures stay as they are. */
export function newWorkCheck<T extends Check>(current: T | null, previous: Check | null): T | null {
  if (!current || !previous) return current;
  const now = current.detail as (Split & { people?: PersonSplit[] }) | null;
  const then = previous.detail as (Split & { people?: PersonSplit[] }) | null;
  if (!now || !then) return current;
  const total = minus(now, then);
  const people = now.people?.map((row) => {
    const left = minus(row, then.people?.find((before) => before.personId === row.personId));
    return whole(left) ? { ...row, ...left } : row;
  });
  return { ...current, detail: { ...now, ...(whole(total) ? total : {}), ...(people ? { people } : {}) } };
}
