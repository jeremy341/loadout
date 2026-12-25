// The desk's warning that account erasure is about to reach a ship it still has to settle (lib/platform/erasure-notice.ts). Brief:
// .ulpi/design/reviewer-erasure-notice.md. Server only.
import { erasureNotices, type ErasureNotice } from "@/lib/platform/erasure-notice";
import { Callout } from "@/reviewer-dash/app/_ui/ui";

export const erasureDay = (date: Date): string => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The day erasure completes for each of these queue rows that needs the warning, keyed by the row's id. */
export async function erasureDays(rows: readonly { id: number | string }[], viewerId: string): Promise<Record<number, string>> {
  const notices = await erasureNotices(rows.map((row) => Number(row.id)), { viewerId });
  return Object.fromEntries([...notices].map(([seq, notice]) => [seq, erasureDay(notice.completesAt)]));
}

export function ErasureCallout({ notice }: { notice: ErasureNotice }) {
  const open = notice.held && notice.banProposal ? "is on hold and has a ban proposal waiting" : notice.held ? "is on hold" : "has a ban proposal waiting";
  return (
    <Callout tone="danger" icon="important">
      <p className="font-bold">{`Account erasure completes on ${erasureDay(notice.completesAt)}`}</p>
      <p className="mt-1">
        A builder on this ship asked for their account to be erased, and the ship {open}. Settle it before that day: erasure is not
        delayed for it.
      </p>
    </Callout>
  );
}
