// Eligibility rules. Pure: no database, no clock of its own. Hack Club Auth verification supplies the identity eligibility state;
// the age helper below is used where a stored birth date is already part of a review rule.
export const AGE_LIMIT = 19;
export const MINIMUM_ELIGIBLE_AGE = 13;

export type EligibilityState = "ok" | "unverified" | "not_admitted";

// Whole years lived on the day `on`, counted by calendar date in UTC. A 29 Feb birthday passes on 1 Mar in common years.
export function ageOn(birthday: Date, on: Date): number {
  const by = birthday.getUTCFullYear();
  const bm = birthday.getUTCMonth();
  const bd = birthday.getUTCDate();
  let years = on.getUTCFullYear() - by;
  const om = on.getUTCMonth();
  const od = on.getUTCDate();
  if (om < bm || (om === bm && od < bd)) years -= 1;
  return years;
}

export function isEligibleAge(birthday: Date, on: Date): boolean {
  const age = ageOn(birthday, on);
  return age >= MINIMUM_ELIGIBLE_AGE && age < AGE_LIMIT;
}

export function admissionRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LOADOUT_ADMISSION_REQUIRED?.trim().toLowerCase() === "true";
}

export function pilotCohortAllows(email: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const configured = env.LOADOUT_PILOT_COHORT_EMAILS?.trim();
  if (!configured) return true;
  const target = email.trim().toLowerCase();
  if (!target) return false;
  return configured.split(",").some((entry) => entry.trim().toLowerCase() === target);
}

// HCA says "verified" once identity checks pass. Anything else (pending, needs_submission, ineligible, empty) is not enough.
export function isVerified(status: string | null | undefined): boolean {
  return typeof status === "string" && status.trim().toLowerCase() === "verified";
}

export function eligibilityState(input: {
  verificationStatus: string | null | undefined;
  admissionRequired?: boolean;
  cohortAllowed?: boolean;
}): EligibilityState {
  const verified = isVerified(input.verificationStatus);
  if (input.admissionRequired && (!verified || input.cohortAllowed !== true)) return "not_admitted";
  return verified ? "ok" : "unverified";
}

export const ELIGIBILITY_MESSAGES: Record<EligibilityState, string> = {
  ok: "Your account is eligible.",
  unverified: "Hack Club Auth has not verified your identity yet. Finish verification there, then sign in again.",
  not_admitted: "Not admitted yet. Participant changes are unavailable until your account is verified and any configured pilot cohort allows access.",
};

export function eligibilityMessage(state: EligibilityState): string {
  return ELIGIBILITY_MESSAGES[state];
}
