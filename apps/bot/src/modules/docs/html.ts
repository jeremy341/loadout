import { decodeEntities, normalizeText, TextBuffer, titleText } from "./html-text-buffer";

export { decodeEntities } from "./html-text-buffer";

export type HtmlSection = { url: string; title: string; anchor: string; heading: string; text: string };

type Table = { header: string[]; rows: string[][] };

type StartTag = { kind: "start"; name: string; id: string | undefined; selfClosing: boolean };
type EndTag = { kind: "end"; name: string };
type Token = StartTag | EndTag | { kind: "text" | "title"; value: string };

const dropped = new Set(["script", "style", "noscript", "svg", "nav", "footer", "header", "aside"]);
const blocks = new Set([
  "p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr",
  "section", "article", "pre", "br", "ul", "ol", "table",
]);
const inline = new Set([
  "a", "b", "strong", "em", "i", "u", "s", "span", "code", "small", "mark",
  "sup", "sub", "abbr", "time", "kbd", "cite", "q", "del", "ins",
]);
const rawEnd = new Map([
  ["script", /<\/script[\t\n\f\r ]*>/gi],
  ["style", /<\/style[\t\n\f\r ]*>/gi],
  ["title", /<\/title[\t\n\f\r ]*>/gi],
]);

// The cursor always points to the first unread character, including after malformed markup.
class HtmlScanner {
  private index = 0;

  constructor(private readonly html: string) {}

  *tokens(): Generator<Token> {
    while (this.index < this.html.length) {
      const start = this.index;
      const angle = this.html.indexOf("<", start);
      if (angle === -1) {
        yield { kind: "text", value: this.html.slice(start) };
        return;
      }
      if (start < angle) yield { kind: "text", value: this.html.slice(start, angle) };
      this.index = angle;
      const token = this.readMarkup();
      if (token) yield token;
    }
  }

  private skipSpace(): void {
    while (/[\t\n\f\r ]/.test(this.html.charAt(this.index))) this.index++;
  }

  private readValue(): string {
    const quote = this.html.charAt(this.index);
    if (quote === '"' || quote === "'") return this.readQuotedValue(quote);
    return this.match(/[^\t\n\f\r <>"']*/y)?.[0] ?? "";
  }

  private readQuotedValue(quote: '"' | "'"): string {
    const start = this.index + 1;
    const end = this.html.indexOf(quote, start);
    this.index = end === -1 ? this.html.length : end + 1;
    return end === -1 ? "" : this.html.slice(start, end);
  }

  private match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.index;
    const match = pattern.exec(this.html);
    if (match) this.index = pattern.lastIndex;
    return match;
  }

  private readAttribute(): { name: string; value: string } | undefined {
    const match = this.match(/[^\t\n\f\r <>/="'\u0000]+/y);
    if (!match) {
      this.index++;
      return undefined;
    }
    const name = match[0].toLowerCase();
    this.skipSpace();
    if (this.html[this.index] !== "=") return { name, value: "" };
    this.index++;
    this.skipSpace();
    return { name, value: this.readValue() };
  }

  private readTag(): StartTag | EndTag | undefined {
    const match = this.match(/<(\/?)([a-z][a-z\d:_-]*|!doctype\b)/iy);
    if (!match?.[2]) {
      this.index++;
      return undefined;
    }
    const name = match[2].toLowerCase();
    const kind = match[1] ? "end" : "start";
    return this.readTagAttributes({ kind, name });
  }

  private readTagAttributes(tag: Pick<StartTag | EndTag, "kind" | "name">): StartTag | EndTag | undefined {
    let id: string | undefined;
    this.skipSpace();
    while (this.index < this.html.length && this.html[this.index] !== "<") {
      const endLength = this.tagEndLength();
      if (endLength) {
        this.index += endLength;
        return { ...tag, id, selfClosing: endLength === 2 };
      }
      const attribute = this.readAttribute();
      if (attribute?.name === "id" && id === undefined) id = attribute.value;
      this.skipSpace();
    }
    return undefined;
  }

  private tagEndLength(): number {
    if (this.html.startsWith("/>", this.index)) return 2;
    return this.html[this.index] === ">" ? 1 : 0;
  }

  private readRaw(closing: RegExp): string {
    const start = this.index;
    const end = this.match(closing);
    if (!end) this.index = this.html.length;
    return this.html.slice(start, end?.index);
  }

  private readMarkup(): Token | undefined {
    const start = this.index;
    if (this.html.startsWith("<!--", start)) {
      const end = this.html.indexOf("-->", start + 4);
      this.index = end === -1 ? this.html.length : end + 3;
      return undefined;
    }
    const tag = this.readTag();
    if (!tag) return { kind: "text", value: this.html.slice(start, this.index) };
    if (tag.name === "!doctype") return undefined;
    return this.readTagContent(tag);
  }

  private readTagContent(tag: StartTag | EndTag): Token | undefined {
    const closing = tag.kind === "start" && !tag.selfClosing ? rawEnd.get(tag.name) : undefined;
    if (closing) {
      const value = this.readRaw(closing);
      return tag.name === "title" ? { kind: "title", value } : undefined;
    }
    return tag.name === "title" ? undefined : tag;
  }
}

function matchesTag(token: Token, tag: StartTag): token is StartTag | EndTag {
  return "name" in token && token.name === tag.name;
}

function isDroppedTag(token: Token): token is StartTag | EndTag {
  return "name" in token && dropped.has(token.name);
}

function depthChange(tag: StartTag | EndTag): number {
  if (tag.kind === "end") return -1;
  return tag.selfClosing ? 0 : 1;
}

function* skipDropped(tokens: Iterable<Token>): Generator<Token> {
  let hidden: StartTag | undefined;
  let depth = 0;
  for (const token of tokens) {
    if (hidden) {
      depth += matchesTag(token, hidden) ? depthChange(token) : 0;
      if (depth === 0) hidden = undefined;
      continue;
    }
    if (!isDroppedTag(token)) {
      yield token;
      continue;
    }
    if (token.kind !== "start" || token.selfClosing) continue;
    hidden = token;
    depth = 1;
  }
}

function* visibleTokens(html: string): Generator<Token> {
  let head = false;
  for (const token of skipDropped(new HtmlScanner(html).tokens())) {
    if ("name" in token && token.name === "head") {
      head = token.kind === "start" && !token.selfClosing;
    } else if (!head || token.kind === "title") {
      yield token;
    }
  }
}

function tokenText(token: Token): string {
  if ("value" in token) return token.kind === "text" ? decodeEntities(token.value) : "";
  if (blocks.has(token.name)) return "\n";
  return inline.has(token.name) ? "" : " ";
}

export function htmlToText(html: string): { title: string; text: string } {
  let title: string | undefined;
  const parts: string[] = [];
  for (const token of visibleTokens(html)) {
    if (token.kind === "title") title ??= titleText(token.value);
    else parts.push(tokenText(token));
  }
  return { title: title ?? "", text: normalizeText(parts.join("")) };
}

type SectionDraft = { id: string | undefined; headingTag: string; heading: string[]; body: string[] };

function slug(heading: string): string {
  return heading.toLowerCase().replace(/[^\p{L}\p{Nd}]+/gu, "-").replace(/^-|-$/g, "");
}

type SectionBody = Pick<HtmlSection, "anchor" | "heading" | "text">;

function finishSection(draft: SectionDraft): SectionBody | undefined {
  const text = normalizeText(draft.body.join(""));
  if (!text) return undefined;
  const heading = normalizeText(draft.heading.join(""));
  const anchor = draft.id === undefined ? slug(heading) : decodeEntities(draft.id);
  return { anchor, heading, text };
}

function startsHeading(token: Token): token is StartTag {
  return token.kind === "start" && /^h[1-6]$/.test(token.name);
}

function startSection(tag: StartTag): SectionDraft {
  return { id: tag.id, headingTag: tag.selfClosing ? "" : tag.name, heading: [], body: [] };
}

function addSectionText(draft: SectionDraft, token: Token): void {
  if (token.kind === "end" && token.name === draft.headingTag) {
    draft.headingTag = "";
    return;
  }
  (draft.headingTag ? draft.heading : draft.body).push(tokenText(token));
}

export function extractHtmlSections(html: string, url: string): HtmlSection[] {
  let title: string | undefined;
  let draft: SectionDraft = { id: undefined, headingTag: "", heading: [], body: [] };
  const result: SectionBody[] = [];
  const flushSection = (): void => {
    const section = finishSection(draft);
    if (section) result.push(section);
  };
  for (const token of visibleTokens(html)) {
    if (token.kind === "title") {
      title ??= titleText(token.value);
      continue;
    }
    if (startsHeading(token)) {
      flushSection();
      draft = startSection(token);
      continue;
    }
    addSectionText(draft, token);
  }
  flushSection();
  return result.map((section) => ({ url, title: title || url, ...section }));
}

type Cell = { start: number; end: number };
type TableDraft = { rows: Cell[][]; row?: Cell[]; cell?: Cell };

function endCell(table: TableDraft, offset: number): void {
  if (table.cell) table.cell.end = offset;
  delete table.cell;
}

function changeRow(table: TableDraft, tag: StartTag | EndTag, offset: number): void {
  endCell(table, offset);
  delete table.row;
  if (tag.kind === "start" && !tag.selfClosing) {
    table.row = [];
    table.rows.push(table.row);
  }
}

function tableTag(drafts: TableDrafts, tag: StartTag | EndTag, text: TextBuffer): void {
  const table = drafts.stack.at(-1);
  if (!table) return;
  if (tag.name === "tr") {
    changeRow(table, tag, text.trimmedEnd);
    return;
  }
  if (tag.name !== "td" && tag.name !== "th") return;
  endCell(table, text.trimmedEnd);
  if (tag.kind === "end" || !table.row) return;
  const cell = { start: text.length, end: text.length };
  drafts.cells.push(cell);
  table.row.push(cell);
  if (!tag.selfClosing) table.cell = cell;
}

type TableDrafts = { stack: TableDraft[]; tables: TableDraft[]; cells: Cell[] };

function applyTableTag(drafts: TableDrafts, token: Token, text: TextBuffer): void {
  if (!("name" in token)) return;
  if (token.name !== "table") {
    tableTag(drafts, token, text);
    return;
  }
  if (token.kind === "start") {
    const table: TableDraft = { rows: [] };
    drafts.tables.push(table);
    if (!token.selfClosing) drafts.stack.push(table);
    return;
  }
  const table = drafts.stack.pop();
  if (table) endCell(table, text.trimmedEnd);
}

// Cell starts arrive in source order. Skip leading whitespace once, even for nested cells.
function trimCellStarts(content: string, cells: Cell[]): void {
  const words = /\S+/g;
  let word = words.exec(content);
  for (const cell of cells) {
    while (word && cell.start >= words.lastIndex) word = words.exec(content);
    cell.start = word ? Math.max(cell.start, word.index) : content.length;
  }
}

export function extractTables(html: string): Table[] {
  const text = new TextBuffer();
  const drafts: TableDrafts = { stack: [], tables: [], cells: [] };
  for (const token of visibleTokens(html)) {
    applyTableTag(drafts, token, text);
    text.append(tokenText(token));
  }
  for (const table of drafts.stack) endCell(table, text.trimmedEnd);
  const content = text.finish();
  trimCellStarts(content, drafts.cells);
  return drafts.tables.map((table) => {
    const rows = table.rows.filter((row) => row.length).map((row) =>
      row.map(({ start, end }) => content.slice(start, end)));
    return { header: rows.shift() ?? [], rows };
  });
}
