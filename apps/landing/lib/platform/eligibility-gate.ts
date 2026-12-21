import { db } from "./db";
import {
  admissionRequired,
  eligibilityMessage,
  eligibilityState,
  pilotCohortAllows,
  type EligibilityState,
} from "./eligibility";
import { localTestAccountsEnabled } from "./local-accounts";
import { isSponsorGuestEmail } from "./sponsor-login";

// Local test identities keep the existing staging flow when the admission gate is off. They have no verified HCA identity, so an
// enabled gate deliberately checks the stored participant record instead of granting this bypass.
export async function eligibilityFor(viewer: { id: string; email: string }): Promise<EligibilityState> {
  // A sponsor guest has no Hack Club identity and sits outside any pilot cohort. It is a throwaway sandbox, so it is always eligible.
  if (isSponsorGuestEmail(viewer.email)) return "ok";
  const requireAdmission = admissionRequired();
  if (!requireAdmission && localTestAccountsEnabled() && viewer.email.endsWith(".test")) return "ok";
  const person = await db().person.findUnique({
    where: { id: viewer.id },
    select: { verificationStatus: true, email: true },
  });
  return eligibilityState({
    verificationStatus: person?.verificationStatus,
    admissionRequired: requireAdmission,
    cohortAllowed: pilotCohortAllows(person?.email ?? ""),
  });
}

// For server actions that create or change participant data. Reads never call this; sign-out is a separate route.
export async function admissionRefusal(viewer: { id: string; email: string }): Promise<string | null> {
  if (!admissionRequired()) return null;
  return (await eligibilityFor(viewer)) === "ok" ? null : eligibilityMessage("not_admitted");
}

// Existing project creation and ship submission also require HCA verification while the new admission gate is off.
export async function eligibilityRefusal(viewer: { id: string; email: string }): Promise<string | null> {
  const state = await eligibilityFor(viewer);
  return state === "ok" ? null : eligibilityMessage(state);
}
