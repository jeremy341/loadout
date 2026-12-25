import { isRealId } from "@/reviewer-dash/lib/real";
import { doubleDipView } from "@/reviewer-dash/lib/doubleDip";
import { FRAUD_KINDS, shipChecksForSeq, type CheckRow } from "@/lib/platform/fraud/checks";
import { archiveUrl } from "@/lib/platform/fraud/config";
import { shipFlags, type ShownFlag } from "@/lib/platform/fraud/evidence-flags-data";
import { dismissShipFlag } from "@/reviewer-dash/app/actions";
import { Badge, Button, Card, CardHeader, Input, Muted, formatDateTime, type Tone } from "@/reviewer-dash/app/_ui/ui";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";

// The automated fraud and verification checks for one ship, newest result per check (lib/platform/fraud/checks.ts). Read-only: the
// desk's verdict is still the reviewer's, and nothing here writes to the project. Every line is fixed text built by the check itself;
// the model's and the automated review check's own words sit under "note" and are rendered as plain text, never as markup.
//
// The automated review check and the time split check carry scores that bear on the second-pass fraud decision, so they are shown only when `showScores` is true
// (the page passes the same gate as the final-review stages); the pre-check and double-dip rows go to every reviewer.
// A sample ship (id below 100000) has no rows: the panel then says the checks are not connected, instead of vanishing and implying
// the ship was checked and found clean.
const KIND_LABEL: Record<string, string> = {
  precheck: "AI pre-check",
  robert: "Automated review check",
  fraudy: "Time split check",
  "double-dip": "Double dip",
};

const STATUS_TONE: Record<string, Tone> = { cleared: "success", flagged: "danger", pending: "neutral", error: "warning", dismissed: "neutral" };
const STATUS_LABEL: Record<string, string> = { cleared: "Clear", flagged: "Flagged", pending: "Waiting", error: "Could not run", dismissed: "Dismissed" };

const asRecord = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

// The parts of a check that did not run. A double-dip row written before the unconnected archive was recorded says nothing about it.
function notChecked(row: CheckRow): string[] {
  const skipped = asRecord(row.detail).skipped;
  const out = Array.isArray(skipped) ? skipped.filter((item): item is string => typeof item === "string") : [];
  if (row.kind === "double-dip" && out.length === 0 && !archiveUrl()) out.push("YSWS archive not connected");
  return out;
}

// The extra lines a row can carry in its detail. Text only, shortened again here as a second line of defense.
function extras(row: CheckRow): string[] {
  const d = asRecord(row.detail);
  const out: string[] = [];
  if (row.kind === "double-dip") {
    // Newer rows say what was skipped in their summary; an older one gets the line here.
    const missed = notChecked(row).filter((item) => !row.summary?.includes(item));
    if (row.status === "cleared" && missed.length > 0) out.push(`Not checked: ${missed.join("; ")}.`);
    const view = doubleDipView(String(d.systemNote ?? ""));
    if (view) out.push(view.text);
  }
  if (row.kind === "robert" && typeof d.note === "string" && d.note) out.push(`Automated check note: ${d.note}`);
  if (row.kind === "precheck") {
    const findings = Array.isArray(d.findings) ? d.findings : [];
    for (const f of findings) {
      const e = asRecord(f).evidence;
      if (typeof e === "string" && e) out.push(`Evidence: ${e}`);
    }
    for (const n of Array.isArray(d.notes) ? d.notes : []) out.push(`Note: ${String(n)}`);
    for (const n of Array.isArray(d.fileNotes) ? d.fileNotes : []) out.push(String(n));
  }
  return out.map((line) => line.slice(0, 600)).slice(0, 8);
}

// How many open flags and flagged checks this viewer would find in the panel, for the heading of the closed section around it.
export async function ChecksToLookAt({ projectId, showScores }: { projectId: number; showScores: boolean }) {
  if (!isRealId(projectId)) return null;
  const [split, flags] = await Promise.all([shipChecksForSeq(projectId), shipFlags(projectId)]);
  const count =
    flags.filter((flag) => !flag.dismissed).length +
    split.current.filter((row) => row.status === "flagged" && (showScores || (row.kind !== "robert" && row.kind !== "fraudy"))).length;
  return count > 0 ? <Badge tone="warning">{count} to look at</Badge> : null;
}

export async function FraudChecksPanel({ projectId, showScores, canDismiss = false }: { projectId: number; showScores: boolean; canDismiss?: boolean }) {
  if (!isRealId(projectId)) {
    return (
      <Card>
        <CardHeader title="Automated checks" icon="info" />
        <DataNote kind="not-connected">
          No automated check ran on this sample ship. The AI pre-check, the automated review check, the time split check and the double-dip
          check do not exist on staging, so a missing result here does not mean the ship is clear.
        </DataNote>
      </Card>
    );
  }
  const visible = (row: CheckRow) => showScores || (row.kind !== "robert" && row.kind !== "fraudy");
  const [split, flags] = await Promise.all([shipChecksForSeq(projectId), shipFlags(projectId)]);
  const rows = split.current.filter(visible);
  const earlier = split.earlier.filter(visible);
  const open = flags.filter((flag) => !flag.dismissed);
  const dismissed = flags.filter((flag) => flag.dismissed);
  // A re-ship keeps the last ship's results. They fold away under their own heading, so nothing from an earlier ship reads as current.
  // A check with no result for this ship is named, so a missing row never reads as a clean one.
  const missing = FRAUD_KINDS.filter((kind) => (showScores || (kind !== "robert" && kind !== "fraudy")) && !rows.some((row) => row.kind === kind)).map((kind) => KIND_LABEL[kind]);
  return (
    <Card>
      <CardHeader title="Automated checks" icon="info" count={rows.length + open.length || undefined} />
      {open.length > 0 && <FlagList flags={open} projectId={projectId} canDismiss={canDismiss} />}
      {rows.length > 0 && <CheckList rows={rows} />}
      {missing.length > 0 && <Muted className="block text-sm">Not run on this ship: {missing.join(", ")}.</Muted>}
      {dismissed.length > 0 && (
        <details className="hc-details mt-4">
          <summary>
            Dismissed flags ({dismissed.length})
          </summary>
          <div className="hc-details-body">
            <FlagList flags={dismissed} projectId={projectId} canDismiss={false} />
          </div>
        </details>
      )}
      {earlier.length > 0 && (
        <details className="hc-details mt-4">
          <summary>
            From earlier ships ({earlier.length})
            <Muted className="text-xs font-normal">results for a version already reviewed</Muted>
          </summary>
          <div className="hc-details-body">
            <CheckList rows={earlier} />
          </div>
        </details>
      )}
    </Card>
  );
}

function CheckList({ rows }: { rows: CheckRow[] }) {
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{KIND_LABEL[row.kind] ?? row.kind}</strong>
            {row.status === "cleared" && notChecked(row).length > 0 ? (
              <Badge tone="warning">Partly checked</Badge>
            ) : (
              <Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{STATUS_LABEL[row.status] ?? row.status}</Badge>
            )}
            {row.score !== null && <Badge outline>{row.kind === "fraudy" ? `${row.score}% by a person` : `Score ${row.score}`}</Badge>}
            <Muted className="ml-auto text-sm">{formatDateTime(row.checkedAt)}</Muted>
          </div>
          {row.summary && <span className="break-words text-sm">{row.summary}</span>}
          {extras(row).map((line, i) => (
            <span key={i} className="hc-caption whitespace-pre-wrap break-words">
              {line}
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

// Evidence flags (lib/platform/fraud/evidence-flags.ts): what LOADOUT's own records say to look at. A reviewer of the queue may dismiss
// one with a reason; the reason and who wrote it stay beside the flag.
function FlagList({ flags, projectId, canDismiss }: { flags: ShownFlag[]; projectId: number; canDismiss: boolean }) {
  return (
    <ul className="mb-4 flex flex-col gap-4">
      {flags.map((flag) => (
        <li key={flag.key} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <strong>{flag.title}</strong>
            <Badge tone={flag.dismissed ? "neutral" : flag.severity === "danger" ? "danger" : "warning"}>
              {flag.dismissed ? "Dismissed" : flag.severity === "danger" ? "Look closely" : "Worth a look"}
            </Badge>
          </div>
          <span className="break-words text-sm">{flag.what}</span>
          {flag.dismissed && (
            <span className="hc-caption text-sm">
              Dismissed by {flag.dismissed.by} on {formatDateTime(flag.dismissed.at)}: {flag.dismissed.reason}
            </span>
          )}
          {!flag.dismissed && canDismiss && (
            <form action={dismissShipFlag} className="mt-1 flex flex-wrap items-center gap-2">
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="key" value={flag.key} />
              <Input name="reason" required maxLength={500} placeholder="Why this is fine" aria-label={`Why "${flag.title}" is fine`} className="min-w-0 flex-1" />
              <Button type="submit" variant="outline" size="sm">
                Dismiss
              </Button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
