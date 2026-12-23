// The Integrity reviews rows: the flags on real ships (lib/platform/fraud/integrity-data.ts), then the sample ships' flags outside
// production. `available` is false only when there is neither a database nor samples to read.
import { databaseConfigured } from "@/lib/platform/db";
import type { ReviewQueueScope } from "@/lib/reviewer/access";
import { listRealIntegrityFlags, type RealIntegrityFlag } from "@/lib/platform/fraud/integrity-data";
import { listIntegrityFlags, type IntegrityFlag } from "./sample/integrity";

export type IntegrityRow = IntegrityFlag | RealIntegrityFlag;

export async function integrityRows(viewerId: string, queues: ReviewQueueScope): Promise<{ rows: IntegrityRow[]; available: boolean }> {
  const real = databaseConfigured() ? await listRealIntegrityFlags(viewerId, queues) : [];
  const sample = listIntegrityFlags();
  return { rows: [...real, ...sample], available: databaseConfigured() || sample.length > 0 };
}
