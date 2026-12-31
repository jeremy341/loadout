import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomOrdersView } from "./CustomOrdersView";

const request = { id: "one", itemName: "Load cell kit", status: "quoted", country: "Portugal", quoteOre: 240, updatedAt: new Date("2026-12-22T10:00:00Z") };
const draw = (requests: (typeof request)[], enabled = true) => renderToStaticMarkup(
  <CustomOrdersView enabled={enabled} permission={enabled ? { ok: true, provisional: true } : { ok: false, message: "Closed." }} requests={requests} />,
);

describe("Custom Orders", () => {
  test("with a request, the form is closed behind its button, above the list", () => {
    const html = draw([request]);
    expect(html).toContain('<details class="pf-co-new">');
    expect(html).toContain("Request an item</summary>");
    expect(html).not.toContain('hidden=""');
    expect(html.indexOf("pf-co-new")).toBeLessThan(html.indexOf('id="my-custom-orders"'));
  });

  test("with no request yet, the form is open and has no button", () => {
    const html = draw([]);
    expect(html).toContain('<details class="pf-co-new" open="">');
    expect(html).toContain('hidden=""');
  });

  test("while requests are closed there is no form", () => {
    const html = draw([request], false);
    expect(html).not.toContain("pf-co-new");
  });
});
