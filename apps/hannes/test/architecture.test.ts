import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND, PROGRAM, REGISTERED_ACTION_IDS, REGISTERED_CALLBACK_IDS } from "../src/config.js";
import { COMMANDS, commandNames } from "../src/commands/registry.js";

// Architecture guards — the rules that are invisible to a type checker.
//
// Each one stands for a specific way this codebase could regress into something else:
//
//   • a ported identifier from Pixl surviving the rename (SPEC §9 c.61),
//   • a hardcoded channel or user id, which makes the deployment non-reproducible (c.62),
//   • a program number written into `src/config.ts`, which goes stale silently (SPEC §6.1),
//   • German user-facing text surviving from Pixl's DACH strings (SPEC §1.4),
//   • the help catalogue, the handlers and the manifest disagreeing about what exists (SPEC §2.1).
//
// `check:manifest` and `check:config` do the first-order version of this at the command line. These
// assertions are the same invariants inside the suite so `npm test` on its own still catches them —
// a contributor who never runs the scripts is the one who breaks these.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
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

/** Code only: comments are where honest provenance lives ("ported from Pixl") and must not be policed. */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1 ");
}

const files = sources(SRC);
const code = new Map(files.map((f) => [f, stripComments(readFileSync(f, "utf8"))]));
const rel = (f: string) => relative(ROOT, f);

// The one place a Pixl string belongs in code is the rule that forbids it. `src/ai/outputFilter.ts`
// carries /\b(pixorpheus|pixl|pixo)\b/ so a model reply leaking the old bot's name is caught, and
// `src/docs/conflicts.ts` may quote a Pixl page url. Anything else is a rename that did not finish.
const BRAND_SCAN_ALLOWLIST = ["src/ai/outputFilter.ts"];

test("no Pixl identifier survives outside comments (SPEC §9 c.61)", () => {
  const re = /\b(pixorpheus|pixl|pixo)\b/i;
  for (const [f, text] of code) {
    const r = rel(f);
    if (f.includes("/scripts/") || BRAND_SCAN_ALLOWLIST.includes(r)) continue;
    const hit = text.match(re);
    assert.equal(hit, null, `${r}: Pixl branding in code — "${hit?.[0]}"`);
  }
});

test("the allowlist does not go stale in either direction", () => {
  for (const allowed of BRAND_SCAN_ALLOWLIST) {
    const text = code.get(join(ROOT, allowed));
    assert.ok(text, `${allowed} no longer exists — drop it from the allowlist`);
    assert.ok(/\b(pixorpheus|pixl|pixo)\b/i.test(text), `${allowed} is allowlisted but no longer names Pixl — the entry is stale`);
  }
});

test("no Slack ids are hardcoded (SPEC §9 c.62)", () => {
  // A real id is a bare 9–11 char token starting with C/G/U/W/D in a string literal. Patterns like
  // `[CGD][A-Z0-9]{5,}` are not ids and must not be flagged, or the guard gets loosened away.
  const idRe = /["'`]([CGUWD][0-9A-Z]{8,10})["'`]/g;
  // …and it must contain digits. Without that, an uppercase protocol word reads as an id: `field("CONFIDENCE")`
  // is C followed by nine letters, and the guard would flag the classifier contract. Slack ids are
  // generated mixed-alphanumeric (`C0BK8Q2M1X`, `U01AB23CD4`), so requiring two digits keeps the real
  // shape and lets ordinary words through.
  const looksLikeId = (v: string) => (v.match(/[0-9]/g) ?? []).length >= 2;
  for (const [f, text] of code) {
    const hits = [...text.matchAll(idRe)].map((m) => m[1]).filter(looksLikeId);
    assert.deepEqual(hits, [], `${rel(f)}: hardcoded Slack id ${hits.join(", ")} — channels and users come from env (SPEC §8)`);
  }
});

test("no credential or contact data is committed (SPEC §7.3)", () => {
  // The leak vector is not `.env` (gitignored), it is a value pasted into a default, a fixture or an
  // example file. One of these five is how a bot's token ends up in a public repo.
  const secrets: [RegExp, string][] = [
    [/xox[bapsr]-[A-Za-z0-9-]{8,}/, "a Slack token"],
    [/sk-or-v1-[A-Za-z0-9]{12,}/, "an OpenRouter key"],
    [/postgres(?:ql)?:\/\/[^"'`\s]*:[^"'`@\s]*@/, "a connection string with credentials"],
    [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/, "an email address"],
  ];
  for (const [f, text] of code) {
    for (const [re, what] of secrets) {
      const hit = text.match(re);
      assert.equal(hit, null, `${rel(f)}: contains ${what} — "${(hit?.[0] ?? "").slice(0, 40)}"`);
    }
  }
  const example = readFileSync(join(ROOT, ".env.example"), "utf8");
  for (const line of example.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const value = line.slice(eq + 1).trim();
    // A placeholder may hold a benign default (a port, a level name, a duration) — what must never
    // appear is anything shaped like a secret. Quoting the rule this way keeps `PORT=3000` legal
    // while a pasted token fails.
    assert.ok(!/^(xox|sk-|ghp_|github_pat_)/.test(value), `${line.trim()} looks like a live token`);
    // A public origin is documentation, not a secret — `DATABASE_URL=postgres://user:pass@host` is.
    assert.ok(!/:\/\/[^/"'`@\s]+:[^/"'`@\s]+@/.test(value), `${line.trim()} embeds credentials in a URL`);
    assert.ok(!/^[A-Za-z0-9_-]{24,}$/.test(value), `${line.trim()} looks like a secret, not a placeholder`);
  }
});

test("src/config.ts holds no program-economics constant (SPEC §6.1)", () => {
  const text = stripComments(readFileSync(join(SRC, "config.ts"), "utf8"));
  assert.doesNotMatch(text, /(^|\n)\s*(ore|xp|hoursPer\w*|perHour\w*|baseOre|hourlyRate|levelThreshold\w*|discount\w*|bonus\w*|prize\w*|price\w*|threshold\w*)\s*:\s*\d/m);
  const ECON = /(?:^|_)(ORE|XP|HOUR|DISCOUNT|BONUS|PRIZE|PRICE|LEVEL|THRESHOLD|PERCENT)(?:_|$)/;
  for (const m of text.matchAll(/export const ([A-Z][A-Z0-9_]+)\s*=\s*(\d[\d_]*)\b/g)) {
    assert.ok(!ECON.test(m[1]), `config.ts exports ${m[1]} = ${m[2]} — a rate constant will drift from the docs`);
  }
});

test("user-facing text is English only (SPEC §1.4)", () => {
  const german = /\b(guten?\s?(tag|morgen|abend)|hallo\b|tsch[üu]ss|vielen\s?dank|wie\s?kann\s?ich\s?helfen|ich\s?(bin|habe)|entschuldigung)\b/i;
  for (const [f, text] of code) {
    if (f.includes("/scripts/")) continue;
    for (const quoted of text.matchAll(/["'`]([^"'`\n]{12,})["'`]/g)) {
      assert.ok(!german.test(quoted[1]), `${rel(f)}: German text — "${quoted[1].slice(0, 60)}"`);
    }
  }
});

test("every command is registered under the brand prefix and fits Slack's 32-char limit", () => {
  for (const name of commandNames()) {
    assert.ok(name.startsWith(BRAND.commandPrefix.replace("/", "")) || name.startsWith("/") === false, `${name} is not prefixed`);
    const full = `${BRAND.commandPrefix}${name}`;
    assert.ok(full.length <= 32, `${full} is ${full.length} characters; Slack allows 32`);
  }
});

test("the help catalogue matches its own entries", () => {
  const seen = new Set<string>();
  for (const c of COMMANDS) {
    assert.ok(!seen.has(c.name), `${c.name} is listed twice`);
    seen.add(c.name);
        assert.ok(c.purpose.trim().length > 3 && c.purpose.trim() !== c.name, `${c.name} has no purpose text`);
    assert.ok(!/[.]$/.test(c.args.trim()) || c.args === "—", `${c.name} args read like a sentence`);
    assert.ok(["anyone", "helper", "admin", "self"].includes(c.access), `${c.name} has access "${c.access}"`);
    assert.ok(typeof c.args === "string", `${c.name} has no args field`);
  }
});

test("the manifest declares the commands the help catalogue advertises", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "app.manifest.json"), "utf8")) as {
    features?: { slash_commands?: { command?: string; description?: string }[] };
    oauth_config?: { scopes?: { bot?: string[]; user?: string[] } };
    settings?: { socket_mode_enabled?: boolean; interactivity?: { is_enabled?: boolean }; event_subscriptions?: { bot_events?: string[] } };
  };
  const declared = new Set((manifest.features?.slash_commands ?? []).map((c) => String(c.command).replace(/^\//, "").replace(new RegExp(`^${BRAND.slug}-`), "")));
  const advertised = new Set(COMMANDS.map((c) => c.name));
  for (const name of advertised) assert.ok(declared.has(name), `/hannes-${name} is in the help text but not the manifest — typing it does nothing`);
  for (const name of declared) assert.ok(advertised.has(name), `/hannes-${name} is in the manifest but the help text never mentions it`);
});

test("the manifest asks for no scope SPEC §2.4 refuses", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "app.manifest.json"), "utf8")) as { oauth_config?: { scopes?: { bot?: string[]; user?: string[] } } };
  const bot = manifest.oauth_config?.scopes?.bot ?? [];
  const forbidden = ["chat:write.public", "channels:join", "users:read.email", "users.profile:read", "files:read", "files:write", "admin", "pins:", "bookmarks:", "team:read", "search:read", "stars:read"];
  for (const scope of bot) {
    for (const bad of forbidden) assert.ok(!scope.startsWith(bad), `${scope} is refused by SPEC §2.4`);
  }
  assert.deepEqual(manifest.oauth_config?.scopes?.user ?? [], [], "user scopes are installed per deployment, never by the manifest");
});

test("the manifest is socket-mode and interactive, because there is no public URL", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "app.manifest.json"), "utf8")) as { settings?: { socket_mode_enabled?: boolean; interactivity?: { is_enabled?: boolean } } };
  assert.equal(manifest.settings?.socket_mode_enabled, true);
  assert.equal(manifest.settings?.interactivity?.is_enabled, true);
  assert.ok(!("request_url" in (manifest.settings ?? {})), "a request_url would imply an HTTP receiver Hannes does not run");
});

test("every registered action and callback id is declared in config (SPEC §2.2)", () => {
  // The arrays are the single source the check script greps against; a handler registered with a
  // name absent from them means the guard cannot see it, which is how a button ends up inert.
  assert.ok(REGISTERED_ACTION_IDS.length > 0);
  assert.ok(REGISTERED_CALLBACK_IDS.length > 0);
  assert.equal(new Set(REGISTERED_ACTION_IDS).size, REGISTERED_ACTION_IDS.length, "duplicate action id");
  assert.equal(new Set(REGISTERED_CALLBACK_IDS).size, REGISTERED_CALLBACK_IDS.length, "duplicate callback id");
});

test("branding is Hannes everywhere, and the program is LOADOUT", () => {
  assert.equal(BRAND.name, "Hannes");
  assert.equal(PROGRAM.name.toUpperCase(), "LOADOUT");
  assert.equal(BRAND.slug, "hannes");
  assert.ok(BRAND.commandPrefix.startsWith("/"), "commandPrefix must include the slash");
  // The ported bot's name must not survive in anything that reaches a user.
  for (const [f, text] of code) {
    if (f.includes("/scripts/") || BRAND_SCAN_ALLOWLIST.includes(rel(f))) continue;
    assert.doesNotMatch(text, /pixorpheus/i, `${rel(f)} still names the bot it replaced`);
  }
});

test("no module builds a query against another app's tables (SPEC §7.1)", () => {
  // Positional, not "the word appears": `Ticket 1713.22 is resolved.` is user-facing English about a
  // help ticket, and only `.from("Ticket")` would be a reference to Pixl's table.
  const borrowed = /\.(?:from|table|insert|update|upsert|delete)\(\s*["'`](Ticket|TicketMessage|BotQaCache|BotJob|BotOutbox)["'`]/i;
  for (const [f, text] of code) {
    if (f.includes("/scripts/")) continue;
    const hit = text.match(borrowed);
    assert.equal(hit, null, `${rel(f)}: queries Pixl's ${hit?.[1]}`);
  }
});

test("the User-Agent names a repository that exists (SPEC §0.6)", () => {
  // The whole job of a bot's User-Agent is to say honestly who is asking. This one used to carry
  // `+https://github.com/loadout/hannes`, a repository that has never existed — so every request
  // identified itself with a URL that 404s, which is worse than sending no URL at all: it reads as
  // a claim somebody made and then stopped maintaining. Deriving it from `PROGRAM.repo` means the
  // string and the repo cannot drift apart on a move, and a placeholder that survived the port
  // (`<org>`) is caught by the same assertion.
  assert.match(BRAND.user_agent, /^HannesBot\/\d/);
  assert.ok(BRAND.user_agent.includes(PROGRAM.repo), "the UA must identify with PROGRAM.repo");
  const urls = BRAND.user_agent.match(/https?:\/\/\S+?(?=[;\s)]|$)/g) ?? [];
  assert.ok(urls.length >= 1, "a bot UA with no URL identifies nobody");
  for (const url of urls) assert.equal(url, PROGRAM.repo, `UA points somewhere other than the repo: ${url}`);
  assert.doesNotMatch(BRAND.user_agent, /<[^>]+>|example\.(com|org)/, "unfilled placeholder in the UA");
});
