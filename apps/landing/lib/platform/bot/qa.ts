// A cached answer expires 90 days after creation or last confirmation.
export const QA_RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

export function qaRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - QA_RETENTION_DAYS * DAY_MS);
}
