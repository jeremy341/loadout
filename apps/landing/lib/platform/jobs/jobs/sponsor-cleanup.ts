// sponsor-cleanup: deletes sponsor guest accounts past their 20 minutes, and with them everything they wrote (see sponsor-account.ts).
// It runs every five minutes, and a sponsor sign-in runs the same sweep, so a guest's work is gone about 20 to 25 minutes after the guest
// signed in. The summary holds counts only.
import type { JobSummary } from "../registry";
import { deleteExpiredSponsorGuests } from "../../sponsor-account";

export async function runSponsorCleanup(now: Date): Promise<JobSummary> {
  const { removed, skipped } = await deleteExpiredSponsorGuests(now);
  return { removed, skipped };
}
