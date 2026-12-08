import { describe, expect, test } from "bun:test";
import { createFakeDocs, type FakeDocs } from "../../contracts/fakes";
import type { DocsHit } from "../../contracts/docs";
import { retrieve } from "./retrieve";
import { buildSearchIndex, searchIndex } from "./searchIndex";

function bigDocs(sectionCount: number): FakeDocs {
  let seed = 11;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  const vocabulary = Array.from({ length: 150 }, (_, index) => `term${index}`).concat(["ore", "hours", "level", "approved"]);
  const pages: Record<string, { title: string; sections: { anchor: string; heading: string; text: string }[] }> = {};
  for (let page = 0; page < sectionCount / 10; page++) {
    pages[`/docs/page-${page}`] = { title: `Page ${page}`, sections: Array.from({ length: 10 }, (_, index) => ({
      anchor: `s${index}`, heading: `Section ${index} ${vocabulary[next() % vocabulary.length]}`,
      text: Array.from({ length: 150 }, () => vocabulary[next() % vocabulary.length]).join(" "),
    })) };
  }
  const docs = createFakeDocs(pages);
  // Page text with Markdown headings, so every section is its own row in the index.
  docs.pageText = async (path) => (pages[path]?.sections ?? []).map((section) => `## ${section.heading} {#${section.anchor}}\n${section.text}`).join("\n\n");
  return docs;
}

describe("retrieve", () => {
  test("ranks a question over 800 sections in well under 100 ms with a warm index, even when the pre-filter finds nothing", async () => {
    const docs = bigDocs(800);
    docs.search = async (): Promise<DocsHit[]> => [];
    const index = await buildSearchIndex(docs);
    expect(index.rows).toHaveLength(800);
    const started = performance.now();
    const result = await retrieve(docs, "how many approved hours of ore for level term5 term9");
    const elapsed = performance.now() - started;
    expect(result.sections.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
    const direct = performance.now();
    searchIndex("how many approved hours of ore for level term5 term9", index);
    expect(performance.now() - direct).toBeLessThan(100);
  });

  test("builds the index once per docs version and again after the docs change", async () => {
    const docs = createFakeDocs({ "/docs/progress": { title: "Progress", sections: [{ anchor: "levels", heading: "Levels", text: "Level 15 needs about 178 approved hours." }] } });
    await retrieve(docs, "level hours");
    const reads = docs.calls.filter((call) => call === "pageText").length;
    await retrieve(docs, "approved hours");
    expect(docs.calls.filter((call) => call === "pageText").length).toBe(reads);
    docs.setPage("/docs/progress", { title: "Progress", sections: [{ anchor: "levels", heading: "Levels", text: "Level 15 needs about 200 approved hours." }] });
    const after = await retrieve(docs, "level hours");
    expect(docs.calls.filter((call) => call === "pageText").length).toBe(reads + 1);
    expect(after.sections[0]?.text).toContain("200");
  });

  test("two questions at the same moment share one index build", async () => {
    const docs = createFakeDocs({ "/docs/progress": { title: "Progress", sections: [{ anchor: "levels", heading: "Levels", text: "Level 15 needs about 178 approved hours." }] } });
    await Promise.all([retrieve(docs, "level hours"), retrieve(docs, "approved hours"), retrieve(docs, "level")]);
    expect(docs.calls.filter((call) => call === "pageText")).toHaveLength(1);
  });

  test("only ranks the whole index when the pre-filter finds nothing", async () => {
    const docs = createFakeDocs({
      "/docs/progress": { title: "Progress", sections: [{ anchor: "levels", heading: "Levels", text: "Level 15 needs about 178 approved hours." }] },
      "/docs/other": { title: "Other", sections: [{ anchor: "x", heading: "Shipping", text: "Boxes travel by post." }] },
    });
    docs.search = async () => [{ section: { path: "/docs/other", anchor: "x", heading: "Shipping", text: "Boxes travel by post." }, score: 1 }];
    const narrowed = await retrieve(docs, "shipping boxes");
    expect(narrowed.sections.map((section) => section.path)).toEqual(["/docs/other"]);
    docs.search = async () => [];
    const full = await retrieve(docs, "approved hours level");
    expect(full.sections[0]?.path).toBe("/docs/progress");
  });
});
