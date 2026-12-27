// What the checks flagged on a ship, with ready wording for the note to the builder. The reviewer ticks what to pass on and the
// sentence is written for them, to edit as they like. Whether a box is ticked is read from the note itself, so a restored draft
// needs nothing extra saved.
export const WORDING_INTRO = "Before this can be approved, please fix:";

export type Finding = { id: string; kind: "approved" | "ai" | "precheck"; label: string; line: string };

export const approvedFinding = (id: string, where: string): Finding => ({
  id,
  kind: "approved",
  label: `Already approved in ${where}`,
  line: `Part of this was already approved in ${where}. Please say what is new since then.`,
});

export const aiFinding = (id: string): Finding => ({
  id,
  kind: "ai",
  label: "Too much AI",
  line: "Much of this looks AI-generated. Please say which parts you wrote yourself and what you changed.",
});

export function precheckFindings(row: { id: string; detail: unknown } | undefined): Finding[] {
  const list = (row?.detail as { findings?: unknown } | null)?.findings;
  if (!row || !Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const { id, label } = (item ?? {}) as { id?: unknown; label?: unknown };
    return typeof id === "string" && typeof label === "string" && label ? [{ id: `check:${row.id}:${id}`, kind: "precheck" as const, label, line: label }] : [];
  });
}

const bullet = (line: string) => `- ${line}`;
export const hasWording = (note: string, line: string): boolean => note.split("\n").includes(bullet(line));

export function toggleWording(note: string, line: string): string {
  if (!hasWording(note, line)) {
    const kept = note.trimEnd();
    const listed = kept.split("\n").some((row) => row.startsWith("- "));
    return [kept, kept.includes(WORDING_INTRO) || listed ? "" : WORDING_INTRO, bullet(line)].filter(Boolean).join("\n");
  }
  const rows = note.split("\n").filter((row) => row !== bullet(line));
  // The opening line goes with the last point, unless the reviewer wrote points of their own.
  const rest = rows.some((row) => row.startsWith("- ")) ? rows : rows.filter((row) => row !== WORDING_INTRO);
  return rest.join("\n").trim();
}
