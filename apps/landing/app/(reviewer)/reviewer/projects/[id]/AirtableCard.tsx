// Whether each person's YSWS submission record for this ship is in Airtable, and whether an organiser has forwarded it to the
// Unified Database, with what the row holds now: the hours HQ may have changed after its own audit, and the justifications
// (Pixl's Airtable card). The name, email, birthday and address columns are never read back.
import { airtableStatus, type AirtablePersonState } from "@/lib/platform/airtable-submit";
import { ActionButton, Badge, Callout, Card, CardHeader, Muted, formatDateTime, type Tone } from "@/reviewer-dash/app/_ui/ui";
import { sendToAirtable } from "./airtable-action";

const STATE: Record<AirtablePersonState["state"], { label: string; tone: Tone }> = {
  "not-sent": { label: "Not sent", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  submitted: { label: "Submitted to Unified", tone: "success" },
  missing: { label: "Row not found in Airtable", tone: "danger" },
  unknown: { label: "Sent, status not read", tone: "warning" },
};

export async function AirtableCard({ projectId, seq, names, canSend, showNotes }: { projectId: string; seq: number; names: Record<string, string>; canSend: boolean; showNotes: boolean }) {
  const people = await airtableStatus(projectId, { withNotes: showNotes });
  if (!people) return null;
  const sent = people.some((person) => person.state !== "not-sent");
  return (
    <Card>
      <CardHeader title="Airtable" icon="clipboard-text" />
      <ul className="flex flex-col gap-2">
        {people.map((person) => {
          const sentHours = Math.round((person.minutes ?? 0) / 6) / 10;
          const nowHours = Math.round((person.nowMinutes ?? person.minutes ?? 0) / 6) / 10;
          const theirs = person.held?.hours;
          return (
            <li key={person.personId} className="flex flex-col gap-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words font-bold">{names[person.personId] ?? "Teammate"}</span>
                <Badge tone={STATE[person.state].tone}>{STATE[person.state].label}</Badge>
                {person.sentAt && (
                  <Muted className="text-xs">
                    {sentHours}h, {formatDateTime(person.sentAt.toISOString())}
                  </Muted>
                )}
              </div>
              {theirs != null &&
                (theirs !== nowHours ? (
                  <Callout tone="warning" icon="important">
                    Airtable has {theirs}h new for this ship, LOADOUT has {nowHours}h. To follow HQ, {theirs < nowHours ? "lower" : "raise"} this
                    person&apos;s approved total by {Math.round(Math.abs(nowHours - theirs) * 10) / 10}h, not to {theirs}h. Re-sending
                    replaces HQ&apos;s figure with ours.
                  </Callout>
                ) : (
                  <Muted className="text-xs">Hours on Airtable: {theirs}h</Muted>
                ))}
              {person.held && person.held.notes.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-xs">What Airtable holds</summary>
                  {person.held.notes.map(([field, value]) => (
                    <div key={field} className="mt-2">
                      <div className="hc-eyebrow">{field}</div>
                      <div className="whitespace-pre-wrap break-words">{value}</div>
                    </div>
                  ))}
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {canSend && (
        <form action={sendToAirtable} className="mt-3">
          <input type="hidden" name="projectId" value={seq} />
          <ActionButton variant="outline" size="sm" pendingLabel="Sending...">
            {sent ? "Re-send to Airtable" : "Send to Airtable"}
          </ActionButton>
        </form>
      )}
    </Card>
  );
}
