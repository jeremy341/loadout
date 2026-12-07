import type { DocsPageRef, DocsSection } from "../../contracts/docs";
import type { IndexedSection } from "./bm25";

export function splitSections(page: DocsPageRef, markdown: string): IndexedSection[] {
  const lines = markdown.split(/\r?\n/);
  const out: IndexedSection[] = [];
  let heading = "";
  let anchor = "";
  let body: string[] = [];
  const save = () => {
    const text = body.join(" ").replace(/\s+/g, " ").trim();
    if (text) out.push({ section: { path: page.path, anchor, heading, text }, title: page.title });
  };
  for (const line of lines) {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) { body.push(line.replace(/[`*_>|]/g, " ")); continue; }
    save();
    const rawHeading = match[2] ?? "";
    heading = rawHeading.replace(/\s+\{#[^}]+\}$/, "").trim();
    anchor = /\{#([^}]+)\}/.exec(rawHeading)?.[1] ?? slug(heading);
    body = [];
  }
  save();
  return out;
}

export function asSections(rows: readonly IndexedSection[]): DocsSection[] { return rows.map((row) => row.section); }

function slug(value: string): string { return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, ""); }
