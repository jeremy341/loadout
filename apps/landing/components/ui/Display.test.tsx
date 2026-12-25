import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Callout } from "./Callout";
import { DataList, DataRow, Metric, MetricStrip } from "./Data";
import { EmptyState } from "./EmptyState";
import { PageHeader } from "./PageHeader";
import { Skeleton } from "./Skeleton";
import { Status } from "./Status";
import { statusKeyFor } from "./statuses";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("Status", () => {
  test("shows the word and carries the tone", () => {
    const out = html(<Status status="changes-requested" />);
    expect(out).toContain(">Changes requested<");
    expect(out).toContain('data-tone="warning"');
    expect(out).toContain('data-status="changes-requested"');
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
});

describe("Callout", () => {
  test("names its tone in words and takes the tone attribute", () => {
    for (const [tone, word] of [["info", "Note"], ["warning", "Warning"], ["error", "Error"], ["success", "Done"]] as const) {
      const out = html(<Callout tone={tone}>Text</Callout>);
      expect(out).toContain(`data-tone="${tone}"`);
      expect(out).toContain(`>${word}<`);
    }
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

  test("a metric is a label, a value and an optional hint", () => {
    const out = html(<MetricStrip><Metric label="Hours" value="42.5" hint="Approved" /></MetricStrip>);
    expect(out).toContain('<dt class="ui-metric-label">Hours</dt>');
    expect(out).toContain('<dd class="ui-metric-value">42.5</dd>');
    expect(out).toContain("Approved");
  });
});
