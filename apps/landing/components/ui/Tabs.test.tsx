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
});
