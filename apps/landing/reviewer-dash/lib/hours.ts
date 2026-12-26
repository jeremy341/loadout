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

/**
 * What a real ship claims on the verdict form, counted as the platform counts it (lib/platform/review-actions.ts): the hours
 * approved before, plus this ship's entries as the journals keep them. An earlier ship's entries are already in the approved hours,
 * which can be lower than what those entries add up to. `deflated` is what the journals cut on this ship's entries.
 */
export function realShipClaim(priorApprovedHours: number, journals: readonly (JournalRow & { earlier_ship?: boolean })[]): { claimed: number; deflated: number; minutes: number } {
  const minutes = (hours: number | string) => Math.round((Number(hours) || 0) * 60);
  const fresh = journals.filter((j) => !j.earlier_ship);
  const logged = fresh.reduce((sum, j) => sum + minutes(j.hours), 0);
  const kept = fresh.reduce((sum, j) => sum + minutes(j.approved_hours ?? j.hours), 0);
  const total = minutes(priorApprovedHours) + kept;
  return { claimed: round1(total / 60), deflated: Math.max(0, round1((logged - kept) / 60)), minutes: total };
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

export type TimeSplitRow = { key: "tracked" | "journals"; label: string; hours: number };

/**
 * The rows that make up logged time, in whole minutes so they add up to the total shown. Whatever is not journals is tracked time
 * the total already counts (only sample ships carry it). Hackatime that the total does not count is returned apart, as evidence.
 */
export function timeSplit(params: {
  loggedHours: number;
  journalHours: number;
  hardware: boolean;
  /** Unrounded Hackatime evidence, or null when there is none. */
  hackatimeHours: number | null;
}): { counted: TimeSplitRow[]; evidence: { hours: number | null } | null } {
  const { loggedHours, journalHours, hardware, hackatimeHours } = params;
  const total = Math.round(loggedHours * 60);
  const journals = Math.min(total, Math.round(journalHours * 60));
  const tracked = total - journals;
  const counted: TimeSplitRow[] = [{ key: "journals", label: "Journals", hours: journals / 60 }];
  if (tracked > 0) counted.unshift({ key: "tracked", label: hardware ? "Lapse" : "Hackatime", hours: tracked / 60 });
  // The Hackatime row already says it when the counted time and the evidence are the same figure.
  const inTotal = !hardware && tracked > 0 && hackatimeHours !== null && Math.round(hackatimeHours * 60) === tracked;
  return { counted, evidence: inTotal ? null : { hours: hackatimeHours } };
}
