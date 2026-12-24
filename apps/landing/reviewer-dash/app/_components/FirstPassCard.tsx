import { hoursAndMinutes, hoursCut } from "@/reviewer-dash/lib/hours";
import { staffName } from "@/reviewer-dash/lib/staffName";
import type { JournalRow } from "@/reviewer-dash/lib/db";
import { Callout, Card, Mono } from "@/reviewer-dash/app/_ui/ui";

/** This ship's entries a reviewer kept less of than was logged. */
export const cutEntries = (journals: readonly JournalRow[]): JournalRow[] =>
  journals.filter((entry) => !entry.earlier_ship && hoursCut(entry.hours, entry.approved_hours));

// What the first reviewer decided, what they cut and what they wrote, for the final reviewer who may overturn it. Their words are not
// shown to someone on the ship.
export function FirstPassCard({
  verdict,
  by,
  at,
  credited,
  logged,
  journals,
  totalReason,
  note,
  isOwner,
  isOwn,
}: {
  verdict: string | null;
  by: string | null;
  at: string | null;
  /** Hours the first pass kept; null when it proposed changes or a ban. */
  credited: number | null;
  logged: number;
  journals: readonly JournalRow[];
  totalReason: string | null;
  note: string | null;
  isOwner: boolean;
  isOwn: boolean;
}) {
  const cut = credited === null ? 0 : Math.max(0, Math.round((logged - credited) * 60) / 60);
  const cutPct = logged > 0 ? Math.round((cut / logged) * 100) : 0;
  const entries = cutEntries(journals);
  return (
    <Card padding="compact">
      <p className="hc-heading text-sm">First pass</p>
      {verdict && verdict !== "approved" && (
        <div className="mt-2">
          <Callout tone="danger" icon="important">
            First reviewer proposed {verdict === "banned" ? "a BAN" : "changes"}. Confirm it, or approve to overturn.
            {verdict === "banned" && !isOwner && <p className="mt-1">Only an owner can confirm a ban. Approving sends it to the owner&apos;s second pass.</p>}
          </Callout>
        </div>
      )}
      <p className="mt-2 text-sm">
        {verdict === "banned" ? "Ban proposed by " : verdict === "needs_changes" ? "Changes proposed by " : "Passed by "}
        <strong>{staffName(by, "a reviewer")}</strong>
        {at && (
          <>
            {" "}
            on <span title={new Date(at).toUTCString()}>{new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
          </>
        )}
        {credited !== null && (
          <>
            {" "}
            · credited <Mono>{hoursAndMinutes(credited)}</Mono> of <Mono>{hoursAndMinutes(logged)}</Mono> logged
          </>
        )}
      </p>
      {cut > 0 && (
        <p className="hc-problem mt-1 text-sm">
          Cut {hoursAndMinutes(cut)}
          {cutPct > 0 ? ` (-${cutPct}%)` : ""}
        </p>
      )}
      {entries.length > 0 && (
        <div className="mt-2">
          <p className="hc-eyebrow mb-1">Entries cut</p>
          <ul className="flex flex-col gap-1 text-sm">
            {entries.map((entry) => (
              <li key={entry.id} className="break-words">
                {entry.title}: {hoursAndMinutes(Number(entry.hours))} to {hoursAndMinutes(Number(entry.approved_hours))}
                {entry.deflation_reason && !isOwn ? `. ${entry.deflation_reason}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
      {totalReason && !isOwn && (
        <div className="mt-2">
          <p className="hc-eyebrow mb-1">Why hours were lowered</p>
          <p className="whitespace-pre-wrap break-words text-sm">{totalReason}</p>
        </div>
      )}
      {note && !isOwn && (
        <div className="mt-2">
          <p className="hc-eyebrow mb-1">Their note</p>
          <p className="whitespace-pre-wrap break-words text-sm">{note}</p>
        </div>
      )}
    </Card>
  );
}
