import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Callout } from "./Callout";
import { DataList, DataRow, Metric, MetricStrip } from "./Data";
import { EmptyState } from "./EmptyState";
import { PageHeader } from "./PageHeader";
import { Skeleton } from "./Skeleton";
import { Status } from "./Status";
import { STATUSES, statusKeyFor, type StatusTone } from "./statuses";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const TONES: StatusTone[] = ["neutral", "info", "warning", "success", "danger"];

describe("Status", () => {
  test("shows the word and carries the tone", () => {
    const out = html(<Status status="changes-requested" />);
    expect(out).toContain(">Changes requested<");
    expect(out).toContain('data-tone="warning"');
    expect(out).toContain('data-status="changes-requested"');
  });

  test("the plan's seven statuses are all in the set", () => {
    for (const key of ["draft", "ready", "in-review", "changes-requested", "approved", "ordered", "shipped"]) expect(key in STATUSES).toBe(true);
  });

  test("every status has a label and a known tone", () => {
    for (const [key, value] of Object.entries(STATUSES)) {
      expect(value.label.length).toBeGreaterThan(0);
      expect(TONES).toContain(value.tone as StatusTone);
      expect(html(<Status status={key as keyof typeof STATUSES} />)).toContain(`>${value.label}<`);
    }
  });

  test("shop availability and expedition states are present", () => {
    for (const key of ["limited", "locked", "sold-out", "in-progress", "equipped", "done"]) expect(key in STATUSES).toBe(true);
  });

  test("the order steps of the data layer are present", () => {
    for (const key of ["placed", "packed", "shipped", "delivered", "cancelled"]) expect(key in STATUSES).toBe(true);
  });

  test("the idea states of the idea boards are present", () => {
    for (const key of ["open", "taken", "closed", "planned", "built", "declined"]) expect(key in STATUSES).toBe(true);
    expect(statusKeyFor("Planned")).toBe("planned");
  });

  test("the Toolbelt use states of the data layer are present", () => {
    for (const key of ["pending", "confirmed", "declined", "blocked"]) expect(key in STATUSES).toBe(true);
    expect(statusKeyFor("confirmed")).toBe("confirmed");
  });

  test("statusKeyFor maps data-layer strings and refuses unknown ones", () => {
    expect(statusKeyFor("needs-changes")).toBe("changes-requested");
    expect(statusKeyFor(" Approved ")).toBe("approved");
    expect(statusKeyFor("in-review")).toBe("in-review");
    // A ship parked for its final checks reads as In review to the builder.
    expect(statusKeyFor("fraud-review")).toBe("in-review");
    expect(statusKeyFor("almost")).toBeNull();
    expect(statusKeyFor("")).toBeNull();
  });

  test("an unknown key does not type-check", () => {
    // @ts-expect-error the set is closed
    const bad = <Status status="almost" />;
    expect(bad).toBeDefined();
  });
});

describe("Callout", () => {
  test("names its tone in words and takes the tone attribute", () => {
    for (const [tone, word] of [["info", "Note"], ["warning", "Warning"], ["error", "Error"], ["success", "Done"]] as const) {
      const out = html(<Callout tone={tone}>Text</Callout>);
      expect(out).toContain(`data-tone="${tone}"`);
      expect(out).toContain(`>${word}<`);
    }
  });

  test("a title replaces the tone word", () => {
    const out = html(<Callout tone="warning" title="Heads up">Text</Callout>);
    expect(out).toContain(">Heads up<");
    expect(out).not.toContain(">Warning<");
  });

  test("is silent unless live; an error interrupts, the rest are polite", () => {
    expect(html(<Callout>Text</Callout>)).not.toContain("role=");
    expect(html(<Callout tone="error" live>Text</Callout>)).toContain('role="alert"');
    expect(html(<Callout tone="success" live>Text</Callout>)).toContain('role="status"');
  });
});

describe("EmptyState", () => {
  test("says what is missing, with an optional title and one action, and keeps its class", () => {
    const out = html(<EmptyState title="No projects yet" action={<button type="button">Start a project</button>}>Your first project will show here.</EmptyState>);
    expect(out).toContain('class="pf-empty pf-paper"');
    expect(out).toContain("<h3>No projects yet</h3>");
    expect(out).toContain("Your first project will show here.");
    expect(out).toContain('class="pf-empty-action"');
  });

  test("without a title or action it is one sentence", () => {
    const out = html(<EmptyState>Nothing here.</EmptyState>);
    expect(out).not.toContain("<h3");
    expect(out).not.toContain("pf-empty-action");
    expect(out).not.toContain("<img");
  });

  test("is one paper sheet even when a page asks for the class again, and the sprite is decoration", () => {
    const out = html(<EmptyState className="pf-paper wide" icon="wrench">Nothing here.</EmptyState>);
    expect(out).toContain('class="pf-empty pf-paper wide"');
    expect(out).toContain("/loadout/sprites/wrench.png");
    expect(out).toContain('alt=""');
  });
});

describe("Skeleton", () => {
  test("announces one Loading status and hides the placeholders", () => {
    const out = html(<Skeleton shape="card" count={2} label="Loading projects" />);
    expect(out.match(/role="status"/g)).toHaveLength(1);
    expect(out).toContain("Loading projects");
    expect(out.match(/aria-hidden="true"/g)?.length).toBe(2);
  });

  test("has no status without a label, and a shape per kind", () => {
    expect(html(<Skeleton />)).not.toContain("role=");
    expect(html(<Skeleton shape="row" count={3} />).match(/pf-skel-line/g)).toHaveLength(3);
    expect(html(<Skeleton shape="block" />)).toContain("pf-skel-block");
  });
});

describe("PageHeader", () => {
  test("has one h1, the lead, and keeps the old classes", () => {
    const out = html(<PageHeader title="Ledger" lead="Every Ore you have earned or spent." />);
    expect(out.match(/<h1/g)).toHaveLength(1);
    expect(out).toContain('<h1 class="pf-z-title">Ledger</h1>');
    expect(out).toContain('class="pf-lead"');
    expect(out).toContain("pf-head");
  });

  test("an accent phrase is part of the one h1, and a long title steps down", () => {
    const out = html(<PageHeader title="Sponsor the" accent="next build." />);
    expect(out).toContain('<h1 class="pf-z-title">Sponsor the <span class="pf-z-accent">next build.</span></h1>');
    expect(html(<PageHeader title="A very long title that a builder typed in themselves" />)).toContain('data-long="true"');
  });

  test("shows the optional stats and the one action only when given", () => {
    const plain = html(<PageHeader title="A" />);
    expect(plain).not.toContain("ui-page-header-stats");
    expect(plain).not.toContain("ui-page-header-action");
    const full = html(<PageHeader title="A" lead="b" stats={<MetricStrip><Metric label="Ore" value="12" /></MetricStrip>} action={<button type="button">New</button>} />);
    expect(full).toContain("ui-page-header-stats");
    expect(full).toContain("ui-page-header-action");
  });
});

describe("DataRow and Metric", () => {
  test("a row is a label and a value in a description list", () => {
    const out = html(<DataList><DataRow label="Email" meta="Used to sign in" action={<a href="#change">Change</a>}>me@example.org</DataRow></DataList>);
    expect(out).toContain("<dl");
    expect(out).toContain('<dt class="ui-data-label">Email</dt>');
    expect(out).toContain("me@example.org");
    expect(out).toContain("Used to sign in");
    expect(out).toContain("ui-data-action");
  });

  test("mono marks a numeric value", () => {
    expect(html(<DataList><DataRow label="Ore" mono>12</DataRow></DataList>)).toContain("data-mono");
    expect(html(<DataList><DataRow label="Name">x</DataRow></DataList>)).not.toContain("data-mono");
  });

  test("a metric is a label, a value and an optional hint", () => {
    const out = html(<MetricStrip><Metric label="Hours" value="42.5" hint="Approved" /></MetricStrip>);
    expect(out).toContain('<dt class="ui-metric-label">Hours</dt>');
    expect(out).toContain('<dd class="ui-metric-value">42.5</dd>');
    expect(out).toContain("Approved");
  });
});
