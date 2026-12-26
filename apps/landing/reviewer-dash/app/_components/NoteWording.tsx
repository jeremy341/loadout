"use client";

import { useEffect, useState, useTransition, type RefObject } from "react";
import { dismissFinding } from "@/reviewer-dash/app/actions";
import { hasWording, toggleWording, type Finding } from "@/reviewer-dash/lib/noteWording";

export type ShownFinding = Finding & { dismissed?: { by: string; reason: string } };

// What the checks flagged, under the note to the builder: tick one to write its sentence into the note, or dismiss it with a
// reason. Nothing shows when nothing was flagged.
export default function NoteWording({ noteRef, projectId, findings, maxLength, onChange, onDismiss }: {
  noteRef: RefObject<HTMLTextAreaElement | null>;
  projectId: number;
  findings: ShownFinding[];
  maxLength: number;
  onChange: () => void;
  onDismiss: (finding: Finding) => void;
}) {
  const [note, setNote] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saving, startSaving] = useTransition();

  useEffect(() => {
    const box = noteRef.current;
    if (!box) return;
    const read = () => setNote(box.value);
    read();
    box.addEventListener("input", read);
    // A restored draft fills the box without an input event, once the form's own effects have run.
    const late = window.setTimeout(read, 500);
    return () => {
      window.clearTimeout(late);
      box.removeEventListener("input", read);
    };
  }, [noteRef]);

  const toggle = (line: string) => {
    const box = noteRef.current;
    if (!box) return;
    const next = toggleWording(box.value, line);
    if (next.length > maxLength) return;
    box.value = next;
    setNote(next);
    onChange();
  };

  const dismiss = (finding: Finding) =>
    startSaving(async () => {
      const result = await dismissFinding(projectId, finding.id, reasons[finding.id] ?? "");
      setError(result && "error" in result && result.error ? result.error : "");
      if (!(result && "error" in result && result.error)) {
        if (hasWording(noteRef.current?.value ?? "", finding.line)) toggle(finding.line);
        onDismiss(finding);
      }
    });

  if (findings.length === 0) return null;
  return (
    <fieldset className="rf-findings">
      <legend className="hc-label">Flagged: tick to tell the builder</legend>
      {error && <p className="hc-caption" role="alert">{error}</p>}
      {findings.map((finding) =>
        finding.dismissed ? (
          <p key={finding.id} className="hc-caption">
            <s>{finding.label}</s> Dismissed by {finding.dismissed.by}: {finding.dismissed.reason}
          </p>
        ) : (
          <div key={finding.id} className="rf-finding">
            <label className="flex items-center gap-2 text-sm" title={finding.line}>
              <input type="checkbox" checked={hasWording(note, finding.line)} onChange={() => toggle(finding.line)} />
              {finding.label}
            </label>
            <div className="rf-finding-dismiss">
              <input
                className="hc-input"
                aria-label={`Why dismiss: ${finding.label}`}
                placeholder="Dismiss with a reason, or leave empty"
                value={reasons[finding.id] ?? ""}
                onChange={(e) => {
                  // Read now: the event is gone by the time the state updater runs.
                  const { value } = e.currentTarget;
                  setReasons((all) => ({ ...all, [finding.id]: value }));
                }}
                // Enter here must not send a verdict.
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (reasons[finding.id]?.trim()) dismiss(finding);
                }}
              />
              {reasons[finding.id]?.trim() && (
                <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" disabled={saving} onClick={() => dismiss(finding)}>
                  Dismiss
                </button>
              )}
            </div>
          </div>
        ),
      )}
    </fieldset>
  );
}
