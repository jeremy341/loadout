// Whether each person's YSWS submission record for this ship is in Airtable, and whether an organiser has forwarded it to the
// Unified Database. Names and states only: no field of the record is read back.
import { airtableStatus, type AirtablePersonState } from "@/lib/platform/airtable-submit";
import { ActionButton, Badge, Card, CardHeader, Muted, formatDateTime, type Tone } from "@/reviewer-dash/app/_ui/ui";
import { sendToAirtable } from "./airtable-action";

const STATE: Record<AirtablePersonState["state"], { label: string; tone: Tone }> = {
  "not-sent": { label: "Not sent", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  submitted: { label: "Submitted to Unified", tone: "success" },
  missing: { label: "Row not found in Airtable", tone: "danger" },
  unknown: { label: "Sent, status not read", tone: "warning" },
};

export async function AirtableCard({ projectId, seq, names, canSend }: { projectId: string; seq: number; names: Record<string, string>; canSend: boolean }) {
  const people = await airtableStatus(projectId);
  if (!people) return null;
  const sent = people.some((person) => person.state !== "not-sent");
  return (
    <Card>
      <CardHeader title="Airtable" icon="clipboard-text" />
      <ul className="flex flex-col gap-2">
        {people.map((person) => (
          <li key={person.personId} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-0 break-words font-bold">{names[person.personId] ?? "Teammate"}</span>
            <Badge tone={STATE[person.state].tone}>{STATE[person.state].label}</Badge>
            {person.sentAt && (
              <Muted className="text-xs">
                {Math.round((person.minutes ?? 0) / 6) / 10}h, {formatDateTime(person.sentAt.toISOString())}
              </Muted>
            )}
          </li>
        ))}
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
