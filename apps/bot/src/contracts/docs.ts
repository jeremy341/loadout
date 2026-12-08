// The docs contract. The docs module (modules/docs) implements DocsSource over the published docs; the program facts,
// the answerer reads through it, so each can be tested against the in-memory fake in contracts/fakes.ts.
// Paths are site paths such as "/docs/progress", never absolute URLs: the platform QA route refuses anything else.
export type DocsSection = {
  path: string;
  // Anchor without the "#", or "" for the page intro.
  anchor: string;
  heading: string;
  // Plain text of the section, no markup.
  text: string;
};

export type DocsCitation = { title: string; path: string; anchor: string };

// A table of a page with its structure kept (the prize catalog is read from table rows, not from flattened text).
// Cells are trimmed text. The real source reads them from the published HTML, the fake from Markdown pipe tables.
export type DocsTable = { header: string[]; rows: string[][] };

export type DocsHit = { section: DocsSection; score: number };

export type DocsPageRef = { path: string; title: string };

export interface DocsSource {
  // Changes whenever any published page changes. Facts and caches key on it (never "once per process").
  version(): Promise<string>;
  pages(): Promise<DocsPageRef[]>;
  // Text of a whole page (headings and paragraphs, one block per line group), or null when the page does not exist.
  // Table rows are not flattened away: read them with tables().
  pageText(path: string): Promise<string | null>;
  section(path: string, anchor: string): Promise<DocsSection | null>;
  // Every table on the page, in order, or [] when there are none or the page does not exist.
  tables(path: string): Promise<DocsTable[]>;
  search(query: string, limit: number): Promise<DocsHit[]>;
}

// Site path for a citation, as the platform QA route wants it: "/docs/progress#work".
export function citationPath(citation: Pick<DocsCitation, "path" | "anchor">): string {
  return citation.anchor ? `${citation.path}#${citation.anchor}` : citation.path;
}
