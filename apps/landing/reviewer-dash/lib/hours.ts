export const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Hours as a journal entry logs them: two decimals, so a quarter hour is not shown as 0.3. */
export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Whether a reviewer kept less than was logged, compared in whole minutes. */
export const hoursCut = (logged: number | string, kept: number | string | null | undefined): boolean =>
  kept != null && Math.round(Number(kept) * 60) < Math.round(Number(logged) * 60);

/** "1h 15m", from unrounded hours. */
export function hoursAndMinutes(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export interface JournalRow {
  hours: number | string;
  approved_hours?: number | string | null;
  user_id?: string;
}

export function computeClaimedHours(params: {
  hackatimeSeconds: number | null | undefined;
  kind?: string | null;
  /** Required for hardware projects to isolate owner journal hours. */
  ownerUserId?: string;
  journals: JournalRow[];
  raw?: boolean;
  /** For showing hours and minutes: no rounding to a tenth of an hour. */
  exact?: boolean;
}): number {
  const { hackatimeSeconds, kind, ownerUserId, journals, raw = false, exact = false } = params;
  const round = exact ? (n: number) => n : round1;
  const journalHours = round(
    journals.reduce((s, j) => s + (Number(raw ? j.hours : (j.approved_hours ?? j.hours)) || 0), 0),
  );
  const rawTrackedHours = round(((Number(hackatimeSeconds) || 0) / 3600));

  if (kind === "hardware") {
    const ownerJournals = ownerUserId ? journals.filter((j) => j.user_id === ownerUserId) : journals;
    const rawOwnerJournalHours = round(
      ownerJournals.reduce((s, j) => s + (Number(j.hours) || 0), 0),
    );
    const hackatimeOnlyHours = Math.max(0, round(rawTrackedHours - rawOwnerJournalHours));
    return round(hackatimeOnlyHours + journalHours);
  }

  return round(rawTrackedHours + journalHours);
}
