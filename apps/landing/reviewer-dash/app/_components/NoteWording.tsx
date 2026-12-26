"use client";

import { useEffect, useState, type RefObject } from "react";
import { hasWording, toggleWording, wordingFor } from "@/reviewer-dash/lib/noteWording";
import { Badge } from "@/reviewer-dash/app/_ui/ui";

// Checkboxes under the note to the builder. Ticking one writes its sentence into the note, which stays editable.
export default function NoteWording({ noteRef, approvedIn, maxLength, onChange }: { noteRef: RefObject<HTMLTextAreaElement | null>; approvedIn?: string; maxLength: number; onChange: () => void }) {
  const [note, setNote] = useState("");

  useEffect(() => {
    const box = noteRef.current;
    if (!box) return;
    const read = () => setNote(box.value);
    read();
    box.addEventListener("input", read);
    return () => box.removeEventListener("input", read);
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

  return (
    // Opening reads the note again: a restored draft fills it without an input event.
    <details className="hc-details" onToggle={() => setNote(noteRef.current?.value ?? "")}>
      <summary>Add what needs fixing</summary>
      <ul className="hc-details-body flex flex-col gap-2">
        {wordingFor({ approvedIn }).map((item) => (
          <li key={item.id}>
            {/* The sentence shows in the note once ticked, so the list stays short. */}
            <label className="flex items-center gap-2 text-sm" title={item.line}>
              <input type="checkbox" checked={hasWording(note, item.line)} onChange={() => toggle(item.line)} />
              {item.label}
              {item.found && <Badge>found</Badge>}
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}
