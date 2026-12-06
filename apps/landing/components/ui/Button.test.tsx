import { describe, expect, spyOn, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ActionBar, countPrimary } from "./ActionBar";
import { Button, ToggleButton } from "./Button";
import { IconButton } from "./IconButton";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("Button", () => {
  test("is a button of type button by default, secondary, medium", () => {
    const out = html(<Button>Save</Button>);
    expect(out).toContain("<button");
    expect(out).toContain('type="button"');
    expect(out).toContain('data-variant="secondary"');
    expect(out).toContain('data-size="md"');
    expect(out).toContain("ui-btn");
  });

  test("carries every variant and size as data attributes", () => {
    for (const variant of ["primary", "secondary", "text", "ghost", "danger"] as const) {
      expect(html(<Button variant={variant}>x</Button>)).toContain(`data-variant="${variant}"`);
    }
    expect(html(<Button size="lg">x</Button>)).toContain('data-size="lg"');
  });

  test("a submit button keeps its type and a caller class is added, not replacing", () => {
    const out = html(<Button type="submit" className="mine">Go</Button>);
    expect(out).toContain('type="submit"');
    expect(out).toContain('class="ui-btn mine"');
  });

  test("disabled uses the native disabled state", () => {
    expect(html(<Button disabled>x</Button>)).toContain("disabled");
  });

  test("loading disables the button, marks it busy and swaps the label", () => {
    const out = html(<Button loading loadingLabel="Saving">Save</Button>);
    expect(out).toContain("disabled");
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain("data-loading");
    expect(out).toContain(">Saving<");
    expect(out).not.toContain(">Save<");
  });

  test("loading without a loadingLabel keeps the label", () => {
    expect(html(<Button loading>Save</Button>)).toContain(">Save<");
  });

  test("an internal href renders a link with the same look", () => {
    const out = html(<Button href="/dashboard/projects" variant="primary">Open</Button>);
    expect(out).toContain("<a");
    expect(out).toContain('href="/dashboard/projects"');
    expect(out).toContain('data-variant="primary"');
    expect(out).not.toContain("<button");
  });

  test("an external link opened in a new tab gets rel noopener noreferrer", () => {
    const out = html(<Button href="https://example.org" target="_blank">Docs</Button>);
    expect(out).toContain('href="https://example.org"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  test("a disabled link has no address and says it is disabled", () => {
    const out = html(<Button href="/dashboard" disabled>Nope</Button>);
    expect(out).not.toContain("href=");
    expect(out).toContain('aria-disabled="true"');
    expect(out).toContain('role="link"');
  });

  test("a loading link is also disabled and busy", () => {
    const out = html(<Button href="/dashboard" loading>Go</Button>);
    expect(out).not.toContain("href=");
    expect(out).toContain('aria-busy="true"');
  });
});

describe("IconButton", () => {
  test("the label is the accessible name and the glyph is hidden", () => {
    const out = html(<IconButton label="Close" icon={<span>x</span>} />);
    expect(out).toContain('aria-label="Close"');
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain("ui-btn-icon");
    expect(out).toContain('type="button"');
  });

  test("works as a link and as a disabled button", () => {
    expect(html(<IconButton label="Home" icon="h" href="/dashboard" />)).toContain('href="/dashboard"');
    expect(html(<IconButton label="Home" icon="h" disabled />)).toContain("disabled");
  });

  test("the type requires a label", () => {
    // @ts-expect-error an icon button without a label must not type-check
    const missing = <IconButton icon="x" />;
    expect(missing).toBeDefined();
  });
});

describe("ToggleButton", () => {
  test("is a named button that says whether it is on", () => {
    const off = html(<ToggleButton label="Save Tinyparse" pressed={false} icon={<span>off</span>} pressedIcon={<span>on</span>} />);
    expect(off).toContain('type="button"');
    expect(off).toContain('class="ui-btn ui-btn-icon ui-btn-toggle"');
    expect(off).toContain('data-variant="toggle"');
    expect(off).toContain('aria-label="Save Tinyparse"');
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain('aria-hidden="true"');
    expect(off).toContain(">off<");
    expect(off).not.toContain(">on<");
  });

  test("shows the on glyph when pressed, or keeps the one glyph when there is only one", () => {
    const on = html(<ToggleButton label="Pin" pressed icon="o" pressedIcon={<span>filled</span>} />);
    expect(on).toContain('aria-pressed="true"');
    expect(on).toContain(">filled<");
    expect(html(<ToggleButton label="Pin" pressed icon={<span>only</span>} />)).toContain(">only<");
  });

  test("passes through the caller's class and busy state", () => {
    const out = html(<ToggleButton label="Pin" pressed={false} icon="o" className="mine" aria-disabled size="lg" />);
    expect(out).toContain("ui-btn-toggle mine");
    expect(out).toContain('aria-disabled="true"');
    expect(out).toContain('data-size="lg"');
  });
});

describe("ActionBar", () => {
  test("is a group, named when given a label, and sticky only when asked", () => {
    const out = html(<ActionBar label="Project actions"><Button>Cancel</Button><Button variant="primary">Save</Button></ActionBar>);
    expect(out).toContain('role="group"');
    expect(out).toContain('aria-label="Project actions"');
    expect(out).not.toContain("data-sticky");
    expect(html(<ActionBar sticky><Button>x</Button></ActionBar>)).toContain("data-sticky");
  });

  test("counts primary buttons", () => {
    expect(countPrimary([<Button key="a" variant="primary">a</Button>, <Button key="b">b</Button>])).toBe(1);
    expect(countPrimary([<Button key="a" variant="primary">a</Button>, <Button key="b" variant="primary">b</Button>])).toBe(2);
  });

  test("warns in development when a group has two primaries", () => {
    const spy = spyOn(console, "error").mockImplementation(() => {});
    html(<ActionBar><Button variant="primary">a</Button><Button variant="primary">b</Button></ActionBar>);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockClear();
    html(<ActionBar><Button variant="primary">a</Button><Button variant="ghost">b</Button></ActionBar>);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
