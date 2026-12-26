// The submission deadline, after Pixl's apps/server/src/submissionDeadline.ts and resubmitNotice.ts. Pure: the caller passes `now`
// and the deadline. LOADOUT has not decided its dates, so the deadline is read from LOADOUT_SUBMISSION_DEADLINE (an ISO date and
// time) and everything here is off while that is unset.
//
// With a deadline set, after it has passed:
//   - no first submission and no update to an approved project;
//   - a ship where changes were asked for may be shipped once more: until deadline + 48h when the changes were asked in the 24h
//     before the deadline, or within 24h of the request when they were asked after it;
//   - that late ship is final: asking for changes again does not reopen submitting;
//   - an owner's extension on one project (Project.deadlineExtendedUntil) overrides all of this until it ends.

export const RESUBMIT_ELIGIBLE_HOURS = 24;
export const RESUBMIT_WINDOW_HOURS = 48;
export const LATE_RESUBMIT_WINDOW_HOURS = 24;
export const EXTENSION_HOURS = 24;
const HOUR_MS = 3_600_000;

// Null when unset or not a date, so a typo never closes submissions.
export function submissionDeadline(raw: string | undefined = process.env.LOADOUT_SUBMISSION_DEADLINE): Date | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

export type DeadlineShip = {
  // needs-changes is the only status with a resubmit window.
  status: string;
  firstShippedAt: Date | null;
  submittedAt: Date | null;
  // When the changes were asked for (statusChangedAt while the project is in needs-changes).
  statusChangedAt: Date | null;
  deadlineExtendedUntil: Date | null;
  rejectedAt?: Date | null;
};

export const SUBMISSIONS_CLOSED_MESSAGE =
  "Submissions have closed. A project where a reviewer asked for changes can be shipped once more: until 48 hours after the deadline if the changes were asked in the 24 hours before it, or within 24 hours of the request if they were asked after it.";

export function submissionsClosedFor(ship: DeadlineShip, now: Date, deadline: Date | null): boolean {
  if (!deadline || now <= deadline) return false;
  // A rejected project is never shipped after the deadline (Pixl).
  if (ship.rejectedAt) return true;
  if (ship.deadlineExtendedUntil && now <= ship.deadlineExtendedUntil) return false;
  if (ship.status !== "needs-changes" || !ship.firstShippedAt || !ship.statusChangedAt) return true;
  const requested = ship.statusChangedAt.getTime();
  const end = deadline.getTime();
  if (requested < end - RESUBMIT_ELIGIBLE_HOURS * HOUR_MS) return true;
  const windowEnd = requested <= end ? end + RESUBMIT_WINDOW_HOURS * HOUR_MS : requested + LATE_RESUBMIT_WINDOW_HOURS * HOUR_MS;
  if (now.getTime() > windowEnd) return true;
  return !!ship.submittedAt && ship.submittedAt > deadline;
}

export const TAKE_BACK_FINAL_MESSAGE = "Submissions have closed. If you take this back, you can't submit it again.";

// A first submission (or update) goes back to a draft when taken back, and after the deadline a draft can't be shipped. A
// resubmission goes back to "needs changes" instead and keeps its window.
export function takeBackIsFinal(ship: { reshippedAt: Date | null; deadlineExtendedUntil: Date | null }, now: Date, deadline: Date | null): boolean {
  return !ship.reshippedAt && submissionsClosedFor({ status: "draft", firstShippedAt: null, submittedAt: null, statusChangedAt: null, deadlineExtendedUntil: ship.deadlineExtendedUntil }, now, deadline);
}

// A ship submitted after the deadline is the last one: the desk marks it "Final resubmit".
export function isFinalResubmit(ship: Pick<DeadlineShip, "submittedAt">, deadline: Date | null): boolean {
  return !!deadline && !!ship.submittedAt && ship.submittedAt > deadline;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function utcLabel(date: Date): string {
  const time = `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} at ${time} UTC`;
}

// The sentence added to a changes-requested note around the deadline, or null when the builder can resubmit as usual.
// An owner's extension that ends later than the ordinary window is the date they get.
export function resubmitNotice(ship: Pick<DeadlineShip, "submittedAt" | "deadlineExtendedUntil">, now: Date, deadline: Date | null): string | null {
  if (!deadline) return null;
  const extended = ship.deadlineExtendedUntil && now <= ship.deadlineExtendedUntil ? ship.deadlineExtendedUntil : null;
  const later = (until: Date) => (extended && extended > until ? extended : until);
  if (extended && isFinalResubmit(ship, deadline)) return `Submissions have closed, but your deadline was extended. You can ship again until ${utcLabel(extended)}.`;
  if (isFinalResubmit(ship, deadline)) return "This was your one resubmit after the deadline, so this project can't be shipped again.";
  const end = deadline.getTime();
  if (now.getTime() > end) {
    const until = later(new Date(now.getTime() + LATE_RESUBMIT_WINDOW_HOURS * HOUR_MS));
    return `Submissions have closed. You can ship once more until ${utcLabel(until)}; that is your last chance.`;
  }
  if (now.getTime() >= end - RESUBMIT_ELIGIBLE_HOURS * HOUR_MS) {
    const until = later(new Date(end + RESUBMIT_WINDOW_HOURS * HOUR_MS));
    return `The deadline is close. You can ship again until ${utcLabel(until)}; after the deadline that is your last chance.`;
  }
  return null;
}
