import { expect, test } from "bun:test";
import { createFakeDocsFromMarkdown } from "../../contracts/fakes";
import { prizeCatalog } from "./catalog";

test("prize names and prices are read from Docs tables", async () => {
  const docs = createFakeDocsFromMarkdown({ "/docs/prizes": "# Prizes\nWorking prize list, provisional prices.\n| Prize | Base price |\n|---|---|\n| Widget | 50 Ore |" });
  expect(await prizeCatalog(docs)).toEqual([{ name: "Widget", baseOre: 50, provisional: true }]);
});
