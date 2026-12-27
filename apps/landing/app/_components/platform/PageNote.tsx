import type { ReactNode } from "react";
import "./page-note.css";

// One plain line about the state of a page (sample preview, provisional values, not open yet): a word, then the sentence,
// closed by a rule. It sits on the page, not in a box.
export function PageNote({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <p className="pf-note">
      <strong>{label}.</strong> {children}
    </p>
  );
}
