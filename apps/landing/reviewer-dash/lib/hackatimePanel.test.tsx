import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HackatimePanel } from "../app/_components/HackatimePanel";
import { emptyHackatimeReport } from "./hackatimeEvidence";

test("does not render a numeric total when a person has no Hackatime data", () => {
  const html = renderToStaticMarkup(createElement(HackatimePanel, { report: emptyHackatimeReport() }));
  expect(html).toContain("No Hackatime data");
  expect(html).toContain("Not linked");
  expect(html).not.toContain("0h");
  expect(html).not.toContain("0 sec");
});
