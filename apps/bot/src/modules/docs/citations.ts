import type { DocsSection } from "../../contracts/docs";

const MAX_LINKS = 10;
const MAX_LINK_LENGTH = 300;

function validLink(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && path.length <= MAX_LINK_LENGTH;
}

// Site paths for the answer's sources. `extraPaths` are whole pages that must be cited too (a conflict names them); a page
// that already has a section link is not added twice.
export function citationLinks(sections: readonly DocsSection[], extraPaths: readonly string[] = []): string[] {
  const links = [...new Set(sections.map((section) => section.anchor ? `${section.path}#${section.anchor}` : section.path))].filter(validLink);
  const cited = new Set(sections.map((section) => section.path));
  const extra = extraPaths.filter((path) => !cited.has(path) && validLink(path));
  return [...new Set([...links, ...extra])].slice(0, MAX_LINKS);
}
