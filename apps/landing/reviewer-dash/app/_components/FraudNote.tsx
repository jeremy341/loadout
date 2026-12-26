import { shipChecksForSeq, type CheckRow } from "@/lib/platform/fraud/checks";
import { Callout } from "@/reviewer-dash/app/_ui/ui";

// The fraud review's score and the fraud reviewer's note for this submission, where the verdict is made. The note is plain text,
// never markup, and never reaches the builder.
export function FraudNoteCard({ row }: { row: CheckRow }) {
  const detail = row.detail && typeof row.detail === "object" && !Array.isArray(row.detail) ? (row.detail as Record<string, unknown>) : {};
  const note = typeof detail.note === "string" ? detail.note.trim() : "";
  const flagged = row.status === "flagged";
  return (
    <div className="rv-fraud-note">
      <Callout tone={flagged ? "danger" : "info"} icon={flagged ? "important" : "view"}>
        <p className="font-bold">Fraud review{row.score === null ? "" : ` · ${row.score}/10`}</p>
        {note ? <p className="whitespace-pre-wrap break-words">{note}</p> : <p>No note was left.</p>}
      </Callout>
    </div>
  );
}

export async function FraudNote({ projectId }: { projectId: number }) {
  const { current } = await shipChecksForSeq(projectId);
  const row = current.find((item) => item.kind === "robert" && (item.status === "cleared" || item.status === "flagged"));
  return row ? <FraudNoteCard row={row} /> : null;
}
