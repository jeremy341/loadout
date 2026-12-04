import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Checkbox, describedByIds, Field, Input, Select, Switch, Textarea } from "./Field";
import { FormErrorSummary } from "./FormErrorSummary";
import { InlineError } from "./InlineError";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const attr = (markup: string, name: string) => new RegExp(`${name}="([^"]*)"`).exec(markup)?.[1];

describe("describedByIds", () => {
  test("joins what is present and gives undefined for nothing", () => {
    expect(describedByIds("a", false, "b", undefined, null)).toBe("a b");
    expect(describedByIds(false, undefined)).toBeUndefined();
  });
});

describe("Field", () => {
  test("the label points at the control", () => {
    const out = html(<Field label="Project name" id="name"><Input name="name" /></Field>);
    expect(out).toContain('<label class="ui-field-label" for="name">Project name</label>');
    expect(out).toContain('id="name"');
  });

  test("a hint describes the control and there is no aria-invalid without an error", () => {
    const out = html(<Field label="Name" hint="Up to 40 characters." id="f"><Input /></Field>);
    expect(out).toContain('id="f-hint"');
    expect(out).toContain('aria-describedby="f-hint"');
    expect(out).not.toContain("aria-invalid");
    expect(out).not.toContain('role="alert"');
  });

  test("an error marks the control invalid and is described after the hint, in an alert", () => {
    const out = html(<Field label="Name" hint="Help" error="Name is taken." id="f"><Input /></Field>);
    expect(out).toContain('aria-describedby="f-hint f-error"');
    expect(out).toContain('aria-invalid="true"');
    expect(out).toMatch(/<p class="ui-inline-error" id="f-error" role="alert">Name is taken\.<\/p>/);
    expect(out).toContain("data-invalid");
  });

  test("an error alone describes the control by the error only", () => {
    const out = html(<Field label="Name" error="Required." id="f"><Input /></Field>);
    expect(attr(out.slice(out.indexOf("<input")), "aria-describedby")).toBe("f-error");
  });

  test("required is stated in words and set on the control", () => {
    const out = html(<Field label="Name" required id="f"><Input /></Field>);
    expect(out).toContain("(required)");
    expect(out).toMatch(/<input[^>]* required/);
  });

  test("Select and Textarea take the same wiring", () => {
    const sel = html(<Field label="Track" error="Pick one." id="s"><Select><option>a</option></Select></Field>);
    expect(sel).toMatch(/<select[^>]*aria-invalid="true"/);
    expect(sel).toContain('aria-describedby="s-error"');
    const area = html(<Field label="Notes" hint="Optional" id="t"><Textarea /></Field>);
    expect(area).toMatch(/<textarea[^>]*aria-describedby="t-hint"/);
    expect(area).toContain("ui-textarea");
  });

  test("a caller's own describedby is kept in front of the field's", () => {
    const out = html(<Field label="x" hint="h" id="f"><Input aria-describedby="extra" /></Field>);
    expect(out).toContain('aria-describedby="extra f-hint"');
  });

  test("an Input outside a Field is still a plain input", () => {
    const out = html(<Input id="solo" aria-invalid />);
    expect(out).toContain('id="solo"');
    expect(out).toContain('aria-invalid="true"');
  });

  test("generated ids connect the label and the control", () => {
    const out = html(<Field label="Auto"><Input /></Field>);
    const forId = attr(out, "for");
    expect(forId).toBeTruthy();
    expect(out).toContain(`id="${forId}"`);
  });
});

describe("Checkbox and Switch", () => {
  test("a checkbox is a labelled checkbox input", () => {
    const out = html(<Checkbox label="Hide my profile" id="c" name="hide" />);
    expect(out).toContain('type="checkbox"');
    expect(out).toContain('for="c"');
    expect(out).toContain("ui-checkbox");
    expect(out).not.toContain('role="switch"');
  });

  test("a switch is a checkbox with role switch", () => {
    const out = html(<Switch label="Notifications" id="n" defaultChecked />);
    expect(out).toContain('role="switch"');
    expect(out).toContain("ui-switch");
    expect(out).toContain("checked");
  });

  test("hint and error are wired and the error is announced", () => {
    const out = html(<Checkbox label="I agree" hint="Read the rules first." error="You must agree." id="c" />);
    expect(out).toContain('aria-describedby="c-hint c-error"');
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('role="alert"');
  });

  test("disabled passes through", () => {
    expect(html(<Switch label="x" disabled />)).toContain("disabled");
  });
});

describe("InlineError", () => {
  test("renders an alert with the message", () => {
    expect(html(<InlineError id="e">Wrong.</InlineError>)).toBe('<p class="ui-inline-error" id="e" role="alert">Wrong.</p>');
  });
  test("renders nothing without a message", () => {
    expect(html(<InlineError id="e">{undefined}</InlineError>)).toBe("");
    expect(html(<InlineError id="e">{""}</InlineError>)).toBe("");
  });
});

describe("FormErrorSummary", () => {
  test("renders nothing with no errors", () => {
    expect(html(<FormErrorSummary errors={[]} />)).toBe("");
  });
  test("lists each error as a link to its control, in a focusable named alert", () => {
    const out = html(<FormErrorSummary errors={[{ fieldId: "name", message: "Name is required." }, { fieldId: "url", message: "Link is not valid." }]} />);
    expect(out).toContain('role="alert"');
    expect(out).toContain('tabindex="-1"');
    expect(out).toContain("aria-labelledby=");
    expect(out).toContain('<a href="#name">Name is required.</a>');
    expect(out).toContain('<a href="#url">Link is not valid.</a>');
    expect(out).toContain("Fix these to continue");
  });
});
