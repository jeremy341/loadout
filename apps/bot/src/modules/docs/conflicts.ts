export type DocsConflict = { terms: readonly string[]; pages: readonly string[]; note: string };
export const DOCS_CONFLICTS: readonly DocsConflict[] = [
  { terms: ["era", "eras"], pages: ["/docs/eras", "/docs/faq", "/docs/progress"], note: "The published pages differ about Era length; the Docs need clarification." },
];

// Whole words only: "era" must not fire inside "general", "operation" or "camera".
function termPattern(conflict: DocsConflict): RegExp {
  const alternatives = conflict.terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join("|")})(?![\\p{L}\\p{N}])`, "iu");
}

export function conflictFor(question: string): DocsConflict | null {
  return DOCS_CONFLICTS.find((conflict) => termPattern(conflict).test(question)) ?? null;
}

// The note names the pages by title; the pages themselves are attached as citation links (see conflictPaths), so they
// reach the reader through the same path-to-link step as every other source instead of as bare text.
export function namesConflict(question: string): string | null {
  const conflict = conflictFor(question);
  if (!conflict) return null;
  return `${conflict.note} Compare the linked pages: ${conflict.pages.map(pageLabel).join(", ")}.`;
}

export function conflictPaths(question: string): string[] {
  return [...(conflictFor(question)?.pages ?? [])];
}

function pageLabel(path: string): string {
  const name = path.split("/").filter(Boolean).at(-1) ?? path;
  return name.length <= 3 ? name.toLocaleUpperCase() : `${name.charAt(0).toLocaleUpperCase()}${name.slice(1)}`;
}
