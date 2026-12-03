import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Dialog, DialogActions, DialogBody } from "./Dialog";
import { Drawer, Sheet } from "./Drawer";
import { SegmentedControl, TabPanel, Tabs, tabIds } from "./Tabs";
import { nextIndex } from "./roving";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const noop = () => {};

describe("nextIndex", () => {
  test("arrows move and wrap", () => {
    expect(nextIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextIndex("ArrowLeft", 2, 3)).toBe(1);
  });
  test("Home and End jump", () => {
    expect(nextIndex("Home", 2, 4)).toBe(0);
    expect(nextIndex("End", 0, 4)).toBe(3);
  });
  test("vertical lists use Up and Down and ignore Left and Right", () => {
    expect(nextIndex("ArrowDown", 0, 3, true)).toBe(1);
    expect(nextIndex("ArrowUp", 0, 3, true)).toBe(2);
    expect(nextIndex("ArrowRight", 0, 3, true)).toBeNull();
  });
  test("other keys and empty lists do nothing", () => {
    expect(nextIndex("Enter", 0, 3)).toBeNull();
    expect(nextIndex("a", 0, 3)).toBeNull();
    expect(nextIndex("ArrowRight", 0, 0)).toBeNull();
  });
});

const items = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "approved", label: "Approved" },
];

describe("Tabs in state mode", () => {
  const out = html(<Tabs label="Projects" items={items} value="draft" onChange={noop} idBase="p" />);

  test("is a named tablist of tab buttons", () => {
    expect(out).toContain('role="tablist"');
    expect(out).toContain('aria-label="Projects"');
    expect(out.match(/role="tab"/g)).toHaveLength(3);
  });

  test("marks only the open tab selected and gives it the tab stop (roving tabindex)", () => {
    expect(out.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(out).toMatch(/id="p-tab-draft"[^>]*aria-selected="true"[^>]*tabindex="0"/);
    expect(out.match(/tabindex="-1"/g)).toHaveLength(2);
  });

  test("each tab points at its panel, and the panel at its tab", () => {
    expect(out).toContain('aria-controls="p-panel-approved"');
    const panel = html(<TabPanel idBase="p" tabKey="draft" active>Body</TabPanel>);
    expect(panel).toContain('role="tabpanel"');
    expect(panel).toContain(`id="${tabIds("p", "draft").panel}"`);
    expect(panel).toContain(`aria-labelledby="${tabIds("p", "draft").tab}"`);
    expect(panel).not.toContain("hidden");
    expect(html(<TabPanel idBase="p" tabKey="all" active={false}>Body</TabPanel>)).toContain("hidden");
  });

  test("with no matching value the first tab holds the tab stop", () => {
    const none = html(<Tabs label="x" items={items} value="zzz" onChange={noop} idBase="q" />);
    expect(none).toMatch(/id="q-tab-all"[^>]*tabindex="0"/);
  });
});

describe("Tabs in link mode", () => {
  const links = [
    { key: "items", label: "Items", href: "/dashboard/shop" },
    { key: "orders", label: "Orders", href: "/dashboard/orders" },
  ];
  const out = html(<Tabs label="Shop sections" items={links} value="orders" />);

  test("is a nav of links with aria-current on the open one and no tab roles", () => {
    expect(out).toContain("<nav");
    expect(out).toContain('aria-label="Shop sections"');
    expect(out).toContain('href="/dashboard/orders"');
    expect(out.match(/aria-current="page"/g)).toHaveLength(1);
    expect(out).toMatch(/href="\/dashboard\/orders"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/dashboard\/orders"/);
    expect(out).not.toContain('role="tab"');
    expect(out).not.toContain("tabindex");
  });
});

describe("SegmentedControl", () => {
  test("is a named radio group; the chosen segment is checked and holds the tab stop", () => {
    const out = html(<SegmentedControl label="Show" items={items} value="approved" onChange={noop} />);
    expect(out).toContain('role="radiogroup"');
    expect(out).toContain('aria-label="Show"');
    expect(out.match(/role="radio"/g)).toHaveLength(3);
    expect(out.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-checked="true"[^>]*tabindex="0"/);
  });

  test("in link mode it is a nav of links", () => {
    const out = html(<SegmentedControl label="Sort" items={[{ key: "a", label: "A", href: "/a" }]} value="a" />);
    expect(out).toContain("<nav");
    expect(out).toContain('aria-current="page"');
  });
});

describe("Dialog", () => {
  test("wraps the modal: a named dialog with the chosen size and variant", () => {
    const out = html(<Dialog open={false} onClose={noop} title="Edit profile" size="wide" variant="danger"><DialogBody>Body</DialogBody></Dialog>);
    expect(out).toContain("<dialog");
    expect(out).toContain("aria-labelledby=");
    expect(out).toContain('data-size="wide"');
    expect(out).toContain('data-variant="danger"');
    expect(out).toContain("Edit profile");
  });

  test("defaults to the form size and the default variant, with a Close button", () => {
    const out = html(<Dialog open={false} onClose={noop} title="T">x</Dialog>);
    expect(out).toContain('data-size="form"');
    expect(out).toContain('data-variant="default"');
    expect(out).toContain(">Close<");
  });

  test("a confirm has no Close button: Cancel is the close", () => {
    const out = html(<Dialog open={false} onClose={noop} title="Remove?" size="confirm" variant="danger">x</Dialog>);
    expect(out).toContain('data-size="confirm"');
    expect(out).not.toContain(">Close<");
  });

  test("a busy dialog is announced as busy and carries the description id", () => {
    const out = html(<Dialog open={false} onClose={noop} title="T" busy describedBy="why">x</Dialog>);
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('aria-describedby="why"');
  });

  test("body and actions are plain layout regions", () => {
    const out = html(<><DialogBody>b</DialogBody><DialogActions>a</DialogActions></>);
    expect(out).toContain("ui-dialog-body");
    expect(out).toContain("ui-dialog-actions");
  });
});

describe("Drawer and Sheet", () => {
  test("a drawer is a named dialog on the right by default, with a labelled Close", () => {
    const out = html(<Drawer open={false} onClose={noop} title="Menu">Links</Drawer>);
    expect(out).toContain("<dialog");
    expect(out).toContain('data-side="right"');
    expect(out).toContain("aria-labelledby=");
    expect(out).toContain('aria-label="Close"');
    expect(out).toContain("Menu");
  });

  test("it can come from the left, and Sheet comes from the bottom", () => {
    expect(html(<Drawer open={false} onClose={noop} title="x" side="left">y</Drawer>)).toContain('data-side="left"');
    expect(html(<Sheet open={false} onClose={noop} title="x">y</Sheet>)).toContain('data-side="bottom"');
    expect(html(<Drawer open={false} onClose={noop} title="x" side="responsive">y</Drawer>)).toContain('data-side="responsive"');
  });
});
