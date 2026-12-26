// Ready wording for the note to the builder: the reviewer ticks what is wrong and the lines are written for them, to edit as
// they like. Whether a box is ticked is read from the note itself, so a restored draft needs nothing extra saved.
export const WORDING_INTRO = "Before this can be approved, please fix:";

export type Wording = { id: string; label: string; line: string };

export function wordingFor(found: { approvedIn?: string }): (Wording & { found?: boolean })[] {
  return [
    ...(found.approvedIn
      ? [{ id: "approved", label: "Already approved elsewhere", line: `Part of this was already approved in ${found.approvedIn}. Please say what is new since then.`, found: true }]
      : []),
    { id: "demo", label: "Demo does not work", line: "The demo does not open or does not work. Please fix it and try the link in a private window." },
    { id: "repo", label: "Source code not reachable", line: "We could not open the source code. Please check the link and make the repository public." },
    { id: "readme", label: "README missing steps", line: "The README needs steps to set up and use the project." },
    { id: "hours", label: "Hours do not match the work", line: "The hours are higher than the work we can see. Please say what you did in that time, or link the commits." },
    { id: "ai", label: "Too much AI", line: "Much of this looks AI-generated. Please say which parts you wrote yourself and what you changed." },
    { id: "track", label: "Does not fit the track", line: "This does not fit the track it was shipped in. Please change the track or explain why it fits." },
  ];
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
