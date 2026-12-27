import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LiftBanForm } from "./Moderate";

describe("lifting a ban", () => {
  test("starts as one button, with no reason box until it is pressed", () => {
    const html = renderToStaticMarkup(<LiftBanForm userId="builder" name="Sam Field" from="bans" />);
    expect(html).toContain("Lift ban");
    expect(html).toContain('type="button"');
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<form");
  });
});
