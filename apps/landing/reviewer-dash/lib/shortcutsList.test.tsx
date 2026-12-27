import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import ShortcutsTable from "../app/_ui/ShortcutsTable";

describe("the shortcuts list", () => {
  test("holds the verdict keys, which no longer have a row under the buttons", () => {
    const html = renderToStaticMarkup(<ShortcutsTable hrefs={new Set()} />);
    for (const key of ["Ctrl", "Shift", "Enter", "Esc", "n", "t"]) expect(html).toContain(`>${key}</kbd>`);
  });
});
