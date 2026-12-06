import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SegmentedControl, Tabs } from "./Tabs";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const noop = () => {};

describe("Tabs markup contract", () => {
  const items = [
    { key: "all", label: "All", count: 12 },
    { key: "draft", label: "Draft" },
  ];

  test("a state strip is a named tablist of tabs with the section kind and class names", () => {
    const out = html(<Tabs label="Projects" items={items} value="draft" onChange={noop} idBase="p" />);
    expect(out).toContain('data-kind="tabs"');
    expect(out).toContain('role="tablist"');
    expect(out).toContain('aria-label="Projects"');
    expect(out).toContain('class="ui-tabs-list"');
    expect(out.match(/role="tab"/g)).toHaveLength(2);
    expect(out.match(/class="ui-tab"/g)).toHaveLength(2);
  });

  test("the open tab is the selected one", () => {
    const out = html(<Tabs label="Projects" items={items} value="draft" onChange={noop} idBase="p" />);
    expect(out).toMatch(/id="p-tab-draft"[^>]*aria-selected="true"/);
    expect(out).toMatch(/id="p-tab-all"[^>]*aria-selected="false"/);
  });

  test("a count renders as a small figure after the label, and only when given", () => {
    const out = html(<Tabs label="Projects" items={items} value="all" onChange={noop} idBase="p" />);
    expect(out).toContain('<span class="ui-tab-count">12</span>');
    expect(out.match(/ui-tab-count/g)).toHaveLength(1);
  });

  test("a space sits between the label and the count, in every mode, so it reads as two words", () => {
    const links = [{ key: "saved", label: "Saved", href: "/dashboard/explore?saved=1", count: 3 }];
    const state = [{ key: "saved", label: "Saved", count: 3 }];
    for (const strip of [
      <Tabs key="state" label="Show" items={state} value="saved" onChange={noop} idBase="p" />,
      <Tabs key="links" label="Show" items={links} value="saved" />,
      <SegmentedControl key="segmented" label="Show" items={state} value="saved" onChange={noop} />,
    ]) {
      const out = html(strip);
      expect(out).toContain('Saved <span class="ui-tab-count">3</span>');
      expect(out.replace(/<[^>]+>/g, "")).toBe("Saved 3");
    }
  });

  test("a count of zero is still shown", () => {
    const out = html(<Tabs label="Show" items={[{ key: "a", label: "Saved", count: 0 }]} value="a" onChange={noop} />);
    expect(out).toContain('Saved <span class="ui-tab-count">0</span>');
  });

  test("link mode is a named nav of links, with the open link marked as the current page", () => {
    const links = [
      { key: "a", label: "Orders", href: "/dashboard/orders" },
      { key: "b", label: "Items", href: "/dashboard/shop" },
    ];
    const out = html(<Tabs label="Shop sections" items={links} value="b" />);
    expect(out).toContain('<nav class="ui-tabs"');
    expect(out).toContain('data-kind="tabs"');
    expect(out).toContain('aria-label="Shop sections"');
    expect(out).toMatch(/<a [^>]*aria-current="page"[^>]*href="\/dashboard\/shop"/);
    expect(out).not.toMatch(/<a [^>]*aria-current[^>]*href="\/dashboard\/orders"/);
    expect(out).not.toContain('role="tablist"');
  });

  test("a segmented control is a radio group with the segmented kind", () => {
    const out = html(<SegmentedControl label="Sort" items={items} value="all" onChange={noop} />);
    expect(out).toContain('data-kind="segmented"');
    expect(out).toContain('role="radiogroup"');
    expect(out.match(/role="radio"/g)).toHaveLength(2);
    expect(out).toMatch(/role="radio"[^>]*aria-checked="true"/);
  });
});
