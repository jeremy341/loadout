// Reads the SYSTEM note the server writes when a ship matches another YSWS
// (apps/server/src/ysws/doubleDip.ts) so the dashboard can show a banner that
// says what kind of double dip it is. The wording here follows that file; an
// unrecognised note still gets a generic banner, never nothing.
export type DoubleDipKind = "undisclosed" | "disclosed" | "imported" | "reship" | "loadout" | "other";

export interface DoubleDipView {
  kind: DoubleDipKind;
  title: string;
  tone: "danger" | "warning";
  text: string;
}

// The note as a lead sentence and one line per match. The note repeats the banner title ("Possible double dip.") and joins
// its matches with "; ", which reads as one long block.
export function doubleDipLines(text: string): { lead: string; matches: string[] } {
  const clean = text.replace(/\s*Possible double dip\./i, "").trim();
  const first = clean.indexOf("; ");
  if (first < 0) return { lead: clean, matches: [] };
  const sentence = clean.lastIndexOf(". ", first);
  return {
    lead: sentence < 0 ? "" : clean.slice(0, sentence + 1),
    matches: clean
      .slice(sentence < 0 ? 0 : sentence + 2)
      .replace(/\.$/, "")
      .split("; "),
  };
}

export function doubleDipView(systemNote: string): DoubleDipView | null {
  const note = systemNote.trim();
  if (!note) return null;
  const text = note.replace(/^SYSTEM:\s*/i, "");
  if (/did NOT disclose/i.test(text))
    return { kind: "undisclosed", title: "Possible undisclosed double dip", tone: "danger", text };
  if (/(?:Player|Builder) disclosed/i.test(text))
    return { kind: "disclosed", title: "Also submitted to another YSWS", tone: "warning", text };
  if (/^Imported from/i.test(text))
    return { kind: "imported", title: "Imported from another YSWS", tone: "warning", text };
  if (/another LOADOUT ship/i.test(text))
    return { kind: "loadout", title: "Matches another LOADOUT ship", tone: "warning", text };
  if (/re-ship/i.test(text))
    return { kind: "reship", title: "Re-ship of an already approved project", tone: "warning", text };
  return { kind: "other", title: "Double dipped with another YSWS", tone: "warning", text };
}
