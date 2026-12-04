import { writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchIndex } from "../docs/fetch.js";
import { parseIndex } from "../docs/bm25.js";

// `npm run test:record` — re-record the offline test corpus from the live docs.
//
// The tests under `test/` never touch the network, so they run in CI, on a plane, and after the site
// is offline. That only buys anything if the fixtures still look like the real thing, so this is the
// other half of the bargain: run it when the published index changes shape and the recorded files
// come back here.
//
// It writes `test/fixtures/search-index.json` — the raw payload, because `parseIndex` is what has to
// survive a MiniSearch upgrade, and a hand-written stand-in would not catch `serializationVersion` or
// `fieldIds` drift. It refuses to write anything the parser rejects, so a truncated fetch cannot
// quietly replace a good fixture with a broken one.

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, "..", "..", "test", "fixtures");

async function main(): Promise<number> {
  const got = await fetchIndex();
  if (!got) {
    console.error("record: could not fetch /docs/search-index.json — nothing written.");
    return 1;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(got.body);
  } catch (e) {
    console.error(`record: index is not JSON (${(e as Error).message}) — nothing written.`);
    return 1;
  }
  let parsed;
  try {
    parsed = parseIndex(payload);
  } catch (e) {
    console.error(`record: the live index does not parse — NOT recording a fixture a test cannot use.`);
    console.error(`  ${(e as Error).message}`);
    console.error("  If this is a MiniSearch version change, fix src/docs/bm25.ts first. That is the bug.");
    return 1;
  }

  const out = join(FIXTURES, "search-index.json");
  writeFileSync(out, JSON.stringify(payload));
  console.log(
    `record: ${out}\n  ${parsed.documentCount} sections over ${parsed.pageCount} pages · ` +
      `${parsed.termMap.size} terms · ${(got.body.length / 1024).toFixed(1)} kB`,
  );
  console.log("  Recorded fixtures are data, not expectations: if a number in them changes, the tests");
  console.log("  that assert on them must be re-read, not re-recorded around.");
  return 0;
}

main().then((code) => process.exit(code));
