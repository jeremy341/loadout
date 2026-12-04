import { test } from "node:test";
import assert from "node:assert/strict";
import { docPageLinks, extractSections, extractTableRows, htmlToText, pageTitle, sectionText } from "../src/docs/html.js";
import { pageHtml } from "./fixtures/docs.js";

// HTML → text, the layer every citation and every fact phrase is matched against.
//
// Two properties matter more than the rest:
//
//   • entity decoding, in decimal *and* hex. The live pages emit `&#x27;`, and a decoder that only
//     handles `&#39;` leaves `That&#x27;s six per track.` in the text, which makes the
//     `/that'?s\s+(six|\d+)\s+per\s+track/` fact phrase silently stop matching.
//   • `&amp;` decoded LAST. Decoding it early turns `&amp;lt;` into `<`, which is how a docs page
//     quoting markup ends up being parsed as markup.

test("named, decimal and hex entities all decode", () => {
  assert.equal(htmlToText("<p>a &amp; b</p>"), "a & b");
  assert.equal(htmlToText("<p>it&#39;s here</p>"), "it's here");
  assert.equal(htmlToText("<p>That&#x27;s six per track.</p>"), "That's six per track.");
  // Every run of spaces collapses to one, including the one an &nbsp; leaves behind.
  assert.equal(htmlToText("<p>&quot;quoted&quot; and&nbsp;spaced</p>"), '"quoted" and spaced');
  // `&#x27;` is an apostrophe, `&#x2F;` and `&#47;` are both a slash: hex and decimal must resolve
  // to the same character, and neither may be mistaken for the other.
  assert.equal(htmlToText("<p>&#x27;&#x2F;&#47;</p>"), "'//");
});

test("double-escaped markup stays escaped", () => {
  // `&amp;lt;` means the page is *showing* `&lt;`. Decoding &amp; first would produce `<` and the
  // tag stripper would then eat the rest of the sentence.
  assert.equal(htmlToText("<p>&amp;lt;not a tag&amp;gt;</p>"), "&lt;not a tag&gt;");
});

test("scripts, styles and comments never reach the text", () => {
  const out = htmlToText("<div><script>var x = 1;</script><style>p{color:red}</style><!-- note -->real prose</div>");
  assert.equal(out, "real prose");
});

test("block ends become newlines so section boundaries survive", () => {
  const out = htmlToText("<h2>Head</h2><p>One</p><p>Two</p><ul><li>a</li><li>b</li></ul>");
  assert.deepEqual(out.split("\n").filter(Boolean), ["Head", "One", "Two", "a", "b"]);
});

test("sections carry their heading anchor, as the index cites them", () => {
  const html = `
    <article>
      <h2 id="work">How an hour becomes Ore</h2>
      <p>Every approved hour earns <strong>10</strong> Ore.</p>
      <h2 id="xp">How an hour becomes Track XP</h2>
      <p>Each approved hour gives <strong>10</strong> Track XP.</p>
    </article>`;
  const secs = extractSections(html);
  assert.deepEqual(secs.map((s) => s.anchor).sort(), ["work", "xp"]);
  assert.match(sectionText(html, "work"), /10 Ore/);
  assert.match(sectionText(html, "xp"), /Track XP/);
});

test("an anchor that no longer exists yields empty, and the caller falls back", () => {
  const html = `<article><h2 id="work">Work</h2><p>text</p></article>`;
  assert.equal(sectionText(html, "moved-away"), "");
  // A page root request must still produce prose rather than nothing.
  assert.match(sectionText(html, ""), /text/);
});

test("the recorded corpus produces the section text the index snippets were built from", () => {
  const html = pageHtml("prizes");
  assert.ok(html.length > 500, "fixture HTML is missing or truncated");
  const anchors = extractSections(html).map((s) => s.anchor);
  assert.ok(anchors.includes("laptops"), `laptops anchor absent: ${anchors.join(", ")}`);
  assert.match(sectionText(html, "laptops"), /1\.25\s*times/i);
});

test("a table survives as rows and cells, which is how the prize catalog is read", () => {
  const html = `
    <table>
      <thead><tr><th>Prize</th><th>Base price</th></tr></thead>
      <tbody>
        <tr><td>ESP32 starter kit</td><td>25 Ore</td></tr>
        <tr><td>Mechanical keyboard</td><td>1,300 Ore</td></tr>
      </tbody>
    </table>`;
  const rows = extractTableRows(html, "Base price");
  assert.ok(rows.length >= 2, `expected data rows, got ${rows.length}`);
  const flat = rows.map((r) => r.join("|")).join("\n");
  assert.match(flat, /ESP32 starter kit\|25 Ore/);
  assert.match(flat, /1,300/);
});

test("table cells are not glued together", () => {
  // Tag-stripping between adjacent cells without a separator is what produced the indexed term
  // `−100before`, so the cell boundary has to survive as text.
  const out = htmlToText("<tr><td>Requisition (10%)</td><td>−100</td></tr>");
  assert.doesNotMatch(out, /100−|−100Requisition|100before/);
});

test("page title drops the site suffix", () => {
  assert.equal(pageTitle("<title>Pricing · LOADOUT</title>"), "Pricing");
  assert.equal(pageTitle("<title>Pricing | LOADOUT Docs</title>"), "Pricing");
  assert.equal(pageTitle("<p>no title</p>"), "");
});

test("internal doc links are collected against the origin", () => {
  const links = docPageLinks(`<a href="/docs/progress#levels">x</a><a href="https://evil.test/y">y</a><a href="pricing">z</a>`, "https://loadout.dino.icu");
  assert.ok(links.some((l) => l.includes("progress")));
  assert.ok(!links.some((l) => l.includes("evil.test")), "an off-origin link must not join the crawl");
});
