// Completes requests only after their stored schedule and configured grace period have both elapsed. It is fail-closed when
// disabled; a failed account stays requested so a later scheduled run retries the idempotent transaction.
import type { JobSummary } from "../registry";
import { purgeErasedAirtableRows } from "../../airtable-submit";
import { completeErasureRequest, listDueErasureRequests, type DueErasureRequest } from "../../privacy-erasure";
import { erasureGraceDays, erasureJobEnabled } from "../../privacy";

type CompleteInput = { requestId: string; now: Date; graceDays: number };
type Runtime = {
  env: Record<string, string | undefined>;
  listDue: (now: Date, graceDays: number) => Promise<DueErasureRequest[]>;
  complete: (input: CompleteInput) => Promise<boolean>;
};

function erasureFailure(): Error {
  const error = new Error("One or more scheduled account erasures failed; requests remain eligible for retry.");
  error.name = "ErasureFailed";
  return error;
}

function uniqueRequestsByPerson(requests: readonly DueErasureRequest[]): DueErasureRequest[] {
  const seen = new Set<string>();
  const unique: DueErasureRequest[] = [];
  for (const request of requests) {
    if (seen.has(request.personId)) continue;
    seen.add(request.personId);
    unique.push(request);
  }
  return unique;
}

export async function runErasureJob(now: Date, overrides: Partial<Runtime> = {}): Promise<JobSummary> {
  const env = overrides.env ?? process.env;
  if (!erasureJobEnabled(env)) return { enabled: false, due: 0, completed: 0 };

  const graceDays = erasureGraceDays(env);
  const listDue = overrides.listDue ?? listDueErasureRequests;
  const complete = overrides.complete ?? completeErasureRequest;
  const requests = uniqueRequestsByPerson(await listDue(now, graceDays));
  let completed = 0;
  let failed = false;
  for (const request of requests) {
    try {
      if (await complete({ requestId: request.id, now, graceDays })) completed += 1;
    } catch {
      failed = true;
    }
  }
  // Airtable rows of erased accounts that could not be deleted before.
  await purgeErasedAirtableRows({ env });
  if (failed) throw erasureFailure();
  return { enabled: true, due: requests.length, completed };
}
