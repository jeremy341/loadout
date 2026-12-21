import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GUIDE_NOTES } from "./guide-notes";

const docs = resolve(import.meta.dir, "../../../../../content/docs");
const read = (slug: string) => readFileSync(resolve(docs, `${slug}.md`), "utf8").replace(/\r\n/g, "\n").replace(/\s+/g, " ");

describe("homepage guide notes", () => {
  for (const note of GUIDE_NOTES) {
    test(`${note.section}: the ${note.slug} guide and its anchor exist`, () => {
      const body = read(note.slug);
      expect(body.length).toBeGreaterThan(0);
      if (note.anchor) expect(body).toContain(`{#${note.anchor}}`);
    });
  }
  test("each note names a different homepage section", () => {
    expect(new Set(GUIDE_NOTES.map((note) => note.section)).size).toBe(GUIDE_NOTES.length);
  });
});
