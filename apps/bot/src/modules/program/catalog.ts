// Prize catalog projection from the published Docs; this module contains no catalog values.
import type { DocsSource } from "../../contracts/docs";
import { isDraftPage, type PrizeFact } from "./facts";
import { extractPrizeRows } from "./prize";

export async function prizeCatalog(docs: DocsSource): Promise<PrizeFact[]> {
  const [text, tables] = await Promise.all([docs.pageText("/docs/prizes"), docs.tables("/docs/prizes")]);
  return extractPrizeRows(tables, /working prize list|provisional prices/i.test(text ?? "") || isDraftPage(text));
}
