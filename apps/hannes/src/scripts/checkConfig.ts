import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND } from "../config.js";

// `npm run check:config` — the rules that are about the *shape* of the deployment, not its logic.
//
// Six checks, each one standing for a class of bug that would otherwise only surface in
// production:
//
//   1. **Every table Hannes touches carries the `hannes_` prefix** (SPEC §7.1). The database is
//      shared with the rest of the program's tooling. An unprefixed name is either a typo or,
//      worse, an accidental write to another app's table.
//   2. **No table from Pixl's schema is referenced.** `Ticket`, `TicketMessage`, `BotQaCache`,
//      `BotJob`, `BotOutbox` are Pixl's; reading them would silently join Hannes to a bot it is
//      meant to replace, and writing them would corrupt that bot's data.
//   3. **Every table in the code has a migration.** A column named in a query that no migration
//      creates is an error at the first request that reaches it, on the day nobody expects one.
//   4. **Every environment variable the code reads is documented in `.env.example`.** An
//      undocumented variable is an invisible deployment dependency, and the ones here change
//      safety behaviour (admin ids, the docs base URL, whether page bodies are fetched at all).
//   5. **No program economics number lives in `src/config.ts`** (SPEC §6.1) — those come from the
//      docs, and a constant here is a number that goes stale silently.
//   6. **No German user-facing text.** The bot speaks English only (SPEC §1.4).
//
// It exits non-zero on any failure so it can run in CI and in a pre-commit hook.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC = join(ROOT, "src");

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (entry.endsWith(".ts")) out.push(p);
  }
  return out;
}

const files = sources(SRC).map((f) => [f, readFileSync(f, "utf8")] as const);
const rel = (f: string) => f.replace(`${ROOT}/`, "");
const errors: string[] = [];
const warnings: string[] = [];

// ─── 1 + 2: table names ─────────────────────────────────────────────────────
//
// A comment saying "Pixl's `Ticket` table" is not a reference to it, and `from` in an English
// sentence is not a SQL keyword. So both scans run over a comment-stripped copy of each file and
// match a name only in a *table position*: the argument of `.from("…")` / `.table("…")`, or the
// identifier after `from`/`into`/`update` inside a template literal that reads like a statement.
// Anything else is text, and text is what produced 130 false positives the first time this ran.

/** Drop comments so prose about a table cannot trip a check on the table itself. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ").replace(/([^:])\/\/[^\n]*/g, "$1 ");
}

// Pixl's schema, which must never appear where a query is built (SPEC §7.1).
const PIXL_TABLES = ["Ticket", "TicketMessage", "BotQaCache", "BotJob", "BotOutbox", "bot_job", "bot_qa_cache", "bot_outbox", "pixelization", "roast", "shop_item"];

const builderRe = /\.(?:from|table|insert|update|upsert|delete)\(\s*["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]/g;
const sqlVerbRe = /\b(select|insert into|update|delete from|on conflict)\b/i;
const rawTableRe = /\b(?:from|into|update)\s+([a-z_][a-z0-9_]{2,})\b/g;
const NOT_A_TABLE = new Set(["select", "lateral", "values", "exists", "unnest", "set", "nothing", "conflict", "constraint", "the", "a", "an", "this", "that", "what", "where"]);
const templateRe = /`(?:[^`\\]|\\[\s\S])*`/g;

const usedTables = new Set<string>();
// A table named only through a const — `const TABLE = "hannes_polls"; .from(TABLE)` — is invisible
// to a positional scan. Resolving that through to the call site would need a mini type-checker, so
// for the *unused migration* direction a `hannes_*` string literal anywhere counts as used. That is
// over-permissive in the harmless direction only: it can hide a redundant migration, never an
// unprefixed or borrowed table.
const namedTables = new Set<string>();
const literalRe = /["'`]([a-z][a-z0-9_]{5,})["'`]/g;

for (const [file, text] of files) {
  const code = stripComments(text);
  const here = new Set<string>();
  for (const m of code.matchAll(builderRe)) here.add(m[1]);
  // Raw SQL counts only inside a template literal that actually reads like a statement, so a
  // sentence containing the word "from" is never parsed as a table reference.
  for (const tpl of code.matchAll(templateRe)) {
    if (!sqlVerbRe.test(tpl[0])) continue;
    for (const m of tpl[0].matchAll(rawTableRe)) if (!NOT_A_TABLE.has(m[1].toLowerCase())) here.add(m[1]);
  }
  for (const m of code.matchAll(literalRe)) if (m[1].startsWith(BRAND.tablePrefix)) namedTables.add(m[1]);
  // Pixl's names are CamelCase and Postgres folds unquoted identifiers, so the comparison is
  // case-insensitive but positional: `from("Ticket")` is a reference, the word "ticket" in an audit
  // action name or an English sentence is not.
  for (const bad of PIXL_TABLES) {
    if (here.has(bad) || here.has(bad.toLowerCase())) errors.push(`${rel(file)}: queries Pixl's "${bad}" — Hannes must not read or write another app's tables (SPEC §7.1)`);
  }
  for (const t of here) usedTables.add(t);
}

for (const table of usedTables) {
  if (!table.startsWith(BRAND.tablePrefix)) errors.push(`table "${table}" does not start with "${BRAND.tablePrefix}" — it is not Hannes' table to touch`);
}

// ─── 3: migrations cover the tables ─────────────────────────────────────────

const migDir = join(ROOT, "migrations");
const migrated = new Set<string>();
for (const f of readdirSync(migDir).filter((x) => x.endsWith(".sql"))) {
  for (const m of readFileSync(join(migDir, f), "utf8").matchAll(/create table if not exists\s+([a-z_][a-z0-9_]*)/g)) migrated.add(m[1]);
}
for (const table of usedTables) if (!migrated.has(table)) errors.push(`table "${table}" is queried but no migration creates it`);
// An unreferenced table is usually a feature that was cut and left half-ported, so it is a warning
// rather than a failure: the migration is harmless, the dead code next to it is not.
for (const table of migrated) if (!usedTables.has(table) && !namedTables.has(table) && table !== "hannes_schema_migrations") warnings.push(`migration creates "${table}" but nothing queries it`);

// ─── 4: env documentation ───────────────────────────────────────────────────

const envExample = readFileSync(join(ROOT, ".env.example"), "utf8");
const documented = new Set([...envExample.matchAll(/^\s*#?\s*([A-Z][A-Z0-9_]{3,})\s*=/gm)].map((m) => m[1]));
const readEnvKeys = new Set<string>();
for (const [, text] of files) {
  for (const m of text.matchAll(/(?:raw|num|bool|channel|httpsUrl|optionalNumber|optionalStr)\(env,\s*"([A-Z][A-Z0-9_]+)"/g)) readEnvKeys.add(m[1]);
  for (const m of text.matchAll(/process\.env\.([A-Z][A-Z0-9_]{3,})/g)) readEnvKeys.add(m[1]);
  for (const m of text.matchAll(/process\.env\[\s*"([A-Z][A-Z0-9_]+)"/g)) readEnvKeys.add(m[1]);
}
for (const key of readEnvKeys) {
  if (key === "NODE_ENV" || key === "PORT" || key === "TZ") continue;
  if (!documented.has(key)) errors.push(`env "${key}" is read by the code but missing from .env.example`);
}

// ─── 5: no program number in config (SPEC §6.1) ─────────────────────────────
//
// `src/config.ts` holds branding, channel names and URLs. An Ore rate, an XP rate, a level
// threshold or a discount percentage belongs in the fact table, read from the docs. A constant
// here is a number that will silently disagree with the site the day the site changes.
// A *named* denylist, not a "looks like a number" heuristic. The first version of this loop
// flagged every two-digit integer whose key did not contain the word "limit" — which meant it
// reported the character budgets in `CONTEXT_BUDGET` as suspected Ore rates, and a check that
// cries wolf gets ignored. §6.1 forbids a specific vocabulary: ore, XP, hours, thresholds,
// discounts, prizes. Names outside that vocabulary are technical knobs and none of this checker's
// business.
const FORBIDDEN_KEYS = /(^|\n)\s*(ore|xp|hoursPer\w*|perHour\w*|orePerHour|pointsPerHour|baseOre|hourlyRate|levelThreshold\w*|discount\w*|bonus\w*|prize\w*|price\w*|threshold\w*|percent\w*)\s*:\s*\d/m;
const configText = readFileSync(join(SRC, "config.ts"), "utf8");
if (FORBIDDEN_KEYS.test(stripComments(configText))) errors.push("src/config.ts declares a program number. Rates come from the docs (§6.1), not from source.");

// The same rule for exported constants: `export const ORE_PER_XP = 4` is the shape a future
// contributor actually reaches for, and it is invisible to a key-name check.
const ECON_NAME = /(?:^|_)(ORE|XP|HOUR|DISCOUNT|BONUS|PRIZE|PRICE|LEVEL|THRESHOLD|PERCENT)(?:_|$)/;
for (const m of stripComments(configText).matchAll(/export const ([A-Z][A-Z0-9_]+)\s*(?::[^=\n]+)?=\s*(\d[\d_]*)(?![\s\S]{0,3}(?:e3|e6|_000))/g)) {
  if (ECON_NAME.test(m[1])) errors.push(`src/config.ts exports "${m[1]} = ${m[2]}". A program-economics constant will silently disagree with the site the day the site changes.`);
}

// ─── 6: language policy ─────────────────────────────────────────────────────
//
// "English only, no exceptions" is a product decision, and the way it breaks is a German string
// ported from Pixl's DACH deployment that renders perfectly in Slack, so nobody notices for weeks.
// Only quoted text is scanned — an identifier named `willkommen` is not user-facing.
const GERMISH = /\b(guten?\s?(tag|morgen|abend)|hallo\b|tsch[üu]ss|vielen\s?dank|wie\s?kann\s?ich\s?helfen|ich\s?(bin|habe)|entschuldigung|keine\s?(ahnung|rechte)\b)\b/i;
for (const [file, text] of files) {
  if (file.includes("/scripts/")) continue;
  for (const [i, line] of text.split("\n").entries()) {
    for (const quoted of line.matchAll(/(["'`])(?:[^"'`\n])*?\1/g)) {
      if (GERMISH.test(quoted[0])) errors.push(`${rel(file)}:${i + 1}: German user-facing text — the program speaks English only.`);
    }
  }
}

if (errors.length) {
  console.error(`check:config FAILED (${errors.length})\n`);
  for (const e of errors) console.error(`  • ${e}`);
  process.exit(1);
}

console.log(`check:config OK — ${usedTables.size} tables, all ${BRAND.tablePrefix}-prefixed and migrated; ${readEnvKeys.size} env vars documented`);
for (const w of warnings) console.log(`  ! ${w}`);
if (!warnings.length) console.log("  no unused migrations");
console.log(`\nReminder (SPEC §7.4): run \`npm run docs:probe\` before the first deploy — it says whether`);
console.log("`robots.txt` still allows /docs/ (jeremy341/loadout#188) or has regressed to Disallow: /,");
console.log("and confirm no other Hannes instance runs against the same channels at the same time.");
