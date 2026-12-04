// Doc-page HTML -> section text.
//
// The extraction order below was validated against all 131 anchored sections in
// the live corpus: every `snippet` in search-index.json is a prefix of the body
// this produces. If a change here breaks that property, `docs/html.test.ts`
// catches it against a recorded fixture.
//
// Ported ideas kept from the Pixl original (`ai/docs.ts`): `<article>` before
// `<main>` before whole-document, and — critically — decoding `&amp;` LAST, so
// `&amp;lt;` becomes `&lt;` rather than `<`.
//
// Hex entities are handled as well as decimal ones, which the original did not. The live site emits
// `That&#x27;s six per track.`, and Pixl's decimal-only decoder left that literal in the text — so
// the fact phrase /that'?s\s+(six|\d+)\s+per\s+track/ matched nothing and Requisitions-per-track
// reported "Not published". `npm run docs:probe` is what surfaced it; a fixture-only test never
// would have.

/** Strip script/style/comments, convert block ends to newlines, drop tags. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\b[^>]*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\b[^>]*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|section|article|br|tr|table|pre)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, "&") // decoded LAST, see header
    .replace(/[ \t]+/g, " ")
    // A closing block tag becomes a newline, and the tag before it becomes a space, so every line
    // after the first arrives as " Head". Phrases in FACT_SPECS are anchored on sentence starts, so
    // the padding is trimmed per line rather than only at the two ends of the document.
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The article body, dropping the repeated docs chrome. */
function mainContent(html: string): string {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (article) return article[1];
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (main) return main[1];
  return html;
}

/** Narrow to the prose container if it is present. */
function docContent(html: string): string {
  const i = html.search(/<div\b[^>]*class="[^"]*\bdoc-content\b[^"]*"[^>]*>/i);
  if (i === -1) return html;
  const open = html.slice(i).match(/^<div\b[^>]*>/i);
  const from = i + (open ? open[0].length : 0);
  const close = html.slice(from).search(/<\/div>\s*<\/article>/i);
  return close === -1 ? html.slice(from) : html.slice(from, from + close);
}

/** A dialog used for accessibility, present on every page and never content. */
const SKIP_ANCHORS = new Set(["a11y-dialog-title"]);

export interface ExtractedSection {
  anchor: string;
  heading: string;
  body: string;
}

/**
 * Split a page into its anchored sections. Each `<hN id="…">` opens a section;
 * content before the first one belongs to the page root (anchor "").
 */
export function extractSections(html: string): ExtractedSection[] {
  const body = docContent(mainContent(html));

  // Locate every anchored heading first, then slice between them. Doing it in
  // one pass over positions keeps the section boundaries exact even when a
  // heading level changes mid-page (h2 on most pages, h3 on /docs/faq).
  const re = /<h([1-6])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/gi;
  const marks: { index: number; end: number; anchor: string; heading: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    if (SKIP_ANCHORS.has(m[2])) continue;
    marks.push({ index: m.index, end: m.index + m[0].length, anchor: m[2], heading: htmlToText(m[3]) });
  }

  const out: ExtractedSection[] = [];
  const rootEnd = marks.length ? marks[0].index : body.length;
  const rootText = htmlToText(body.slice(0, rootEnd));
  // A real page root is the intro prose; a bare title repeated as text is not.
  if (rootText.length > 20) out.push({ anchor: "", heading: "", body: rootText });

  for (let i = 0; i < marks.length; i++) {
    const start = marks[i].end;
    const end = i + 1 < marks.length ? marks[i + 1].index : body.length;
    out.push({
      anchor: marks[i].anchor,
      heading: marks[i].heading,
      // The heading's own text is dropped so the body starts at the prose,
      // which is what makes an extracted body a superset of the index snippet.
      body: htmlToText(body.slice(start, end)),
    });
  }
  return out;
}

/**
 * The single section a citation points at. `anchor` "" means the page root.
 * Falls back to the whole readable body, so a heading that has moved still
 * yields text rather than nothing.
 */
export function sectionText(html: string, anchor: string): string {
  const sections = extractSections(html);
  if (!anchor) {
    const root = sections.find((s) => s.anchor === "");
    return root ? root.body : htmlToText(docContent(mainContent(html)));
  }
  const hit = sections.find((s) => s.anchor === anchor);
  return hit ? hit.body : "";
}

/** The page's <title>, used as the index `title` fallback. */
export function pageTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!m) return "";
  // The live titles are `LOADOUT Docs: Prizes & requests` — a prefix, not the `Page · Site` suffix
  // Pixl's DACH deployment produced. Stripping only the suffix left the brand inside every indexed
  // title, so a search for "prizes" ranked the brand word instead of the page.
  return htmlToText(m[1])
    .replace(/^\s*LOADOUT\s*(Docs?)?\s*[:|–—-]\s*/i, "")
    .replace(/\s*[:|–—·-]\s*LOADOUT.*$/i, "")
    .trim();
}

/** Same-origin /docs/* page links, skipping asset paths. */
export function docPageLinks(html: string, origin: string): string[] {
  const out = new Set<string>();
  // The anchor and query are captured and dropped, not rejected: `href="/docs/progress#levels"` is
  // a link to a page, and the original pattern refused to match anything containing `#`, so every
  // anchored internal link in the docs nav was invisible to the crawler.
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#?]+)(?:[#?][^"']*)?["']/gi)) {
    let href = m[1];
    if (href.startsWith(origin)) href = href.slice(origin.length);
    if (!href.startsWith("/docs")) continue;
    const lastSeg = href.replace(/\/+$/, "").split("/").pop() || "";
    if (lastSeg.includes(".")) continue; // .css/.js, not a page
    out.add(href.replace(/\/+$/, ""));
  }
  out.delete("/docs/search-index.json");
  return [...out];
}

/**
 * Rows of a table, cells kept separate.
 *
 * Needed because tag-stripping glues table cells into junk terms — the live
 * index literally contains `−100before` and `partillustrationtimeabout`. For the
 * prize catalog the cell boundaries ARE the data, so it must be parsed from the
 * markup instead of from flattened text.
 *
 * `scope` narrows to one region of the page (e.g. the text following a heading)
 * so a page with two tables does not merge them.
 */
export function extractTableRows(html: string, scope?: string): string[][] {
  let region = html;
  if (scope) {
    const at = region.indexOf(scope);
    if (at !== -1) region = region.slice(at);
    const nextHeading = region.slice(1).search(/<h[1-6]\b/i);
    if (nextHeading !== -1) region = region.slice(0, nextHeading + 1);
  }
  const rows: string[][] = [];
  for (const tr of region.match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi) ?? []) {
    const cells = [...tr.matchAll(/<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi)].map((m) =>
      htmlToText(m[2]).replace(/\s+/g, " ").trim(),
    );
    if (cells.length) rows.push(cells);
  }
  return rows;
}
