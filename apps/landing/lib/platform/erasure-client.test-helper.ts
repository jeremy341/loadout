// The erasure transaction with room for a slow test machine; Prisma's default is five seconds.
import { db } from "./db";

export const patientErasureClient = {
  $transaction: ((run: Parameters<ReturnType<typeof db>["$transaction"]>[0]) => db().$transaction(run, { timeout: 60_000 })) as unknown as ReturnType<typeof db>["$transaction"],
};
