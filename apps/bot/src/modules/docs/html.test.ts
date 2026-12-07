import { expect, test } from "bun:test";
import { decodeEntities, extractHtmlSections, extractTables, htmlToText } from "./html";

test("decodes supported entities once and preserves unknown and incomplete references", () => {
  expect(decodeEntities("&AMP; &lt;&GT; &QuOt;&APOS;&NbSp; &#65;&#x42;&#X1F600;"))
    .toBe("& <> \"'  AB\u{1F600}");
  expect(decodeEntities("&amp;lt; &unknown; &amp &#x; &#1114112; &#x110000;"))
    .toBe("&lt; &unknown; &amp &#x;  ");
});

test("extracts a clean title and removes head, comments and hidden elements", () => {
  const hidden = ["script", "style", "noscript", "svg", "nav", "footer", "header", "aside"];
  const html = '<!doctype html><HEAD>metadata<title> Ore &amp;\t\n hours </title></HEAD>'
    + hidden.map((tag) => `<${tag}><h1>hidden</h1></${tag}>`).join("")
    + "a<!-- <p> hidden </p> -->b<nav><nav>nested</nav>hidden</nav>c"
    + '<script>if (a < b) s = "<nav>";</script>'
    + "<style>p::before { content: '<x>'; }</style>d"
    + "<noscript/><svg/>e";
  expect(htmlToText(html)).toEqual({ title: "Ore & hours", text: "abcde" });
  expect(htmlToText("body")).toEqual({ title: "", text: "body" });
  expect(htmlToText("<title>A &lt; B</title><title>Second</title>x").title).toBe("A < B");
});

test("joins inline text and adds separators at other tags", () => {
  const inline = ["a", "b", "strong", "em", "i", "u", "s", "span", "code", "small",
    "mark", "sup", "sub", "abbr", "time", "kbd", "cite", "q", "del", "ins"];
  const middle = inline.map((tag) => `<${tag}>x</${tag}>`).join("");
  expect(htmlToText(`a${middle}b<td>c</td><custom-tag>d</custom-tag>e`).text)
    .toBe(`a${"x".repeat(inline.length)}b c d e`);
  expect(htmlToText('a<a href=">">b</a>c').text).toBe("abc");
});

test("uses line breaks at block tags and normalizes whitespace and punctuation", () => {
  const blocks = ["p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr",
    "section", "article", "pre", "ul", "ol", "table"];
  for (const tag of blocks) {
    expect(htmlToText(`a<${tag}>b</${tag}>c`).text).toBe("a\nb\nc");
  }
  expect(htmlToText("a<br>b</br>c").text).toBe("a\nb\nc");
  const source = "  a\t  b\r\n  c \n\t\n\n d . , ; : ! ? % ) ] ( x [ y &lt;p&gt; &amp;lt; ";
  expect(htmlToText(source).text).toBe("a b\nc\n\nd.,;:!?%)] (x [y <p> &lt;");
});

test("extracts introductory and heading sections with decoded IDs and Unicode slugs", () => {
  const html = "<title> Docs </title><p>Intro</p><header><h2>Hidden</h2> skip </header>"
    + '<H1 CLASS="x>y" ID=first&amp;last>One <em>&amp; two</em></H1><p>First</p>'
    + "<h2>Empty</h2><h3> -- CAF\u00C9 / \u6771\u4EAC 42 ! </h3>Second"
    + "<h4 id=''>Explicit empty ID</h4>Third";
  expect(extractHtmlSections(html, "/docs")).toEqual([
    { url: "/docs", title: "Docs", anchor: "", heading: "", text: "Intro" },
    { url: "/docs", title: "Docs", anchor: "first&last", heading: "One & two", text: "First" },
    { url: "/docs", title: "Docs", anchor: "caf\u00E9-\u6771\u4EAC-42", heading: "-- CAF\u00C9 / \u6771\u4EAC 42!", text: "Second" },
    { url: "/docs", title: "Docs", anchor: "", heading: "Explicit empty ID", text: "Third" },
  ]);
});

test("uses the URL when the title is absent and omits empty sections", () => {
  expect(extractHtmlSections("<p>Only text</p>", "/docs"))
    .toEqual([{ url: "/docs", title: "/docs", anchor: "", heading: "", text: "Only text" }]);
  expect(extractHtmlSections("<h2>Heading only</h2>", "/docs")).toEqual([]);
  expect(extractHtmlSections("<title> </title><h2>Unclosed<h3>Next</h3>Text", "/docs"))
    .toEqual([{ url: "/docs", title: "/docs", anchor: "next", heading: "Next", text: "Text" }]);
});

test("extracts multiple tables, skips rows without cells, and keeps empty cells", () => {
  const html = "<table><tr>ignored</tr><thead><tr><th>A <em>&amp; B</em></th><td></td></tr></thead>"
    + "<tbody><tr><td><p>One</p><p>two</p></td><td><script>hidden</script>3</td></tr></tbody></table>"
    + "<table><tr></tr></table><aside><table><tr><td>hidden</td></tr></table></aside>";
  expect(extractTables(html)).toEqual([
    { header: ["A & B", ""], rows: [["One\n\ntwo", "3"]] },
    { header: [], rows: [] },
  ]);
});

test("extracts nested tables in opening order and closes unfinished rows and cells", () => {
  const html = "<table><tr><td>Before<table><tr><th>Inner</th></tr></table>After</td></tr>"
    + "<tr><td>A<td>B";
  expect(extractTables(html)).toEqual([
    { header: ["Before\n\nInner\n\nAfter"], rows: [["A", "B"]] },
    { header: ["Inner"], rows: [] },
  ]);
});

test("recovers from stray angles and unterminated tags, and skips unfinished comments", () => {
  expect(htmlToText("a < 2 <<b>x</b> <broken tail").text).toBe("a < 2 <x <broken tail");
  expect(htmlToText('a <span title="unterminated > b').text).toBe('a <span title="unterminated > b');
  expect(htmlToText("before<!-- no ending <b>after").text).toBe("before");
  expect(htmlToText("before<script>unfinished").text).toBe("before");
  expect(htmlToText("<p>unclosed").text).toBe("unclosed");
  const spaced = "<table><tr><td>".repeat(1000) + "\u2003".repeat(10_000);
  expect(extractTables(spaced)).toEqual(Array.from({ length: 1000 }, () => ({ header: [""], rows: [] })));
  const malformed = "<tag ".repeat(20_000);
  expect(htmlToText(malformed).text).toBe(malformed.trim());
});
