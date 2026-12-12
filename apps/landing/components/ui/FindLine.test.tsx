import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FindLine } from "./FindLine";
import { PaperSelect } from "./PaperSelect";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("FindLine", () => {
  test("is a GET search form with a labelled search input and a quiet submit button", () => {
    const out = html(<FindLine label="Find" action="/dashboard/shop" inputId="shop-q" defaultValue="pico" />);
    expect(out).toMatch(/^<form [^>]*role="search"/);
    expect(out).toContain('action="/dashboard/shop"');
    expect(out).toContain('method="get"');
    expect(out).toContain('<label class="ui-find-label" for="shop-q">Find</label>');
    expect(out).toMatch(/<input [^>]*id="shop-q"[^>]*type="search"[^>]*name="q"[^>]*value="pico"/);
    expect(out).toMatch(/<button [^>]*type="submit"/);
    expect(out).toContain('data-variant="secondary"');
    expect(out).toContain(">Search</button>");
  });

  test("has no count and no Saved link unless asked", () => {
    const out = html(<FindLine label="Find" />);
    expect(out).not.toContain('role="status"');
    expect(out).not.toContain("<a ");
  });

  test("the count is a live region, which stays while it is empty", () => {
    expect(html(<FindLine label="Find" count="12 items" />)).toContain('<p class="ui-find-count" role="status">12 items</p>');
    expect(html(<FindLine label="Find" count="" />)).toContain('<p class="ui-find-count" role="status"></p>');
  });

  test("the Saved link reads Saved and the number as two words, and marks the open view", () => {
    const out = html(<FindLine label="Find" saved={{ href: "/dashboard/explore?saved=1", count: 3 }} />);
    expect(out).toMatch(/<a [^>]*class="ui-find-saved"[^>]*href="\/dashboard\/explore\?saved=1"/);
    expect(out).toMatch(/<svg [^>]*aria-hidden="true"/);
    const link = out.slice(out.indexOf("<a "), out.indexOf("</a>"));
    expect(link.replace(/<[^>]+>/g, "")).toBe("Saved 3");
    expect(link).not.toContain("aria-current");
    expect(html(<FindLine label="Find" saved={{ href: "/dashboard/explore", count: 0, active: true }} />)).toContain('aria-current="page"');
  });

  test("a hint is shown under the line and read with the box, next to any description the page gives", () => {
    const out = html(<FindLine label="Search" inputId="ex-q" hint="Search by a name." inputProps={{ "aria-describedby": "other" }} />);
    expect(out).toContain('<p class="ui-find-hint" id="ex-q-hint">Search by a name.</p>');
    expect(out).toMatch(/<input [^>]*aria-describedby="other ex-q-hint"/);
    expect(html(<FindLine label="Search" inputId="ex-q" />)).not.toContain("aria-describedby");
  });

  test("keeps extra controls inside the form and a hidden label as the name", () => {
    const out = html(
      <FindLine label="Search ideas" hideLabel>
        <input type="hidden" name="status" value="open" />
      </FindLine>,
    );
    expect(out).toContain('class="pf-sr"');
    expect(out).toMatch(/name="status"[^>]*value="open"[\s\S]*<\/form>$/);
  });
});

describe("PaperSelect", () => {
  test("is a native select named by its own label, with a hidden arrow", () => {
    const out = html(
      <PaperSelect label="Sort" id="sort" name="sort" defaultValue="new" className="mine">
        <option value="new">Newest</option>
      </PaperSelect>,
    );
    expect(out).toContain('class="ui-paper-select mine"');
    expect(out).toContain('<label class="ui-paper-select-label" for="sort">Sort</label>');
    expect(out).toMatch(/<select [^>]*name="sort"[^>]*id="sort"[^>]*class="ui-input ui-paper-select-input"/);
    expect(out).toMatch(/<option value="new" selected="">Newest<\/option>/);
    expect(out).toContain('class="ui-paper-select-arrow" aria-hidden="true"');
  });

  test("makes an id when none is given and can hide the label", () => {
    const out = html(<PaperSelect label="Sort" hideLabel><option>Newest</option></PaperSelect>);
    const id = /<label class="pf-sr" for="([^"]+)"/.exec(out)?.[1];
    expect(id).toBeDefined();
    expect(out).toContain(`id="${id}"`);
  });
});
