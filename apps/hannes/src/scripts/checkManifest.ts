import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND, REGISTERED_ACTION_IDS, REGISTERED_CALLBACK_IDS } from "../config.js";
import { PROGRAM } from "../config.js";
import { COMMANDS } from "../commands/registry.js";

// `npm run check:manifest` — the guard that keeps the Slack app config and the code identical.
//
// Three lists have to agree, and today only one of them is checked by Slack:
//
//   • what the source registers   (`app.command`, `app.action`, `app.view`)
//   • what `app.manifest.json` declares, which is what Slack will actually deliver
//   • what `/hannes-help` advertises (`COMMANDS` in registry.ts)
//
// When they drift, the failure is silent in the worst direction: a command that is in the help
// text but not in the manifest does nothing when typed, and an action that is rendered on a card
// but not registered makes the button do nothing at all. Both look like a broken bot.
//
// So this greps, and exits non-zero on any mismatch in either direction. It is deliberately
// syntactic: the point is "does a registration exist for this name", and an AST for that would be
// a bigger thing to keep correct than the check it provides.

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

/** Every literal name passed to a registrar, across the tree. */
function collect(pattern: RegExp): Set<string> {
  const found = new Set<string>();
  for (const file of sources(SRC)) {
    const text = readFileSync(file, "utf8");
    // `app.command(cmdName("ore")` registers `/hannes-ore`: unwrap the helper call so the
    // comparison is against the same shape the other lists use.
    for (const m of text.matchAll(pattern)) {
      const raw = m[1] ?? m[2];
      if (!raw) continue;
      found.add(raw.replace(/^\/hannes-/, "").replace(/^hannes-/, ""));
    }
  }
  return found;
}

const commandRe = /app\.command\(\s*(?:cmdName\(\s*"([a-z_]+)"\s*\)|"\/([a-z_-]+)")/g;
const actionRe = /app\.action\(\s*(?:\{\s*[^}]*?)?"([a-z_]+)"/g;
const viewRe = /app\.view\(\s*(?:\{\s*callback_id:\s*)?"([a-z_]+)"/g;

// Bolt's `app.message(...)` matches `message.*` for every subtype and also `app_mention`, so one
// listener is what the six manifest subscriptions resolve to.
const registersAppMessage = sources(SRC).some((f) => /app\.message\(/.test(readFileSync(f, "utf8")));
const registeredCommands = collect(commandRe);
const registeredActions = collect(actionRe);
const registeredViews = collect(viewRe);

const catalogCommands = new Set(COMMANDS.map((c) => c.name));
const declaredActions = new Set<string>(REGISTERED_ACTION_IDS);
const declaredViews = new Set<string>(REGISTERED_CALLBACK_IDS);

/**
 * Only the parts this check reads. The manifest's own authority is Slack's app-manifest reference;
 * re-declaring the whole schema here would be a second thing to keep correct.
 */
interface Manifest {
  features?: {
    // Slack's app-manifest reference caps this array at 50 entries, and each command string at 32
    // characters. The older per-app settings page documents 25, and app settings has been seen to
    // reject above that, so the check warns at 25 and fails at 50 rather than picking a side.
    slash_commands?: { command?: string; description?: string; usage_hint?: string }[];
    unfurl_domains?: string[];
  };
  oauth_config?: { scopes?: { bot?: string[]; user?: string[] } };
  settings?: {
    event_subscriptions?: { bot_events?: string[] };
    socket_mode_enabled?: boolean;
    interactivity?: { is_enabled?: boolean };
  };
  outgoing_domains?: string[];
}

const manifestPath = join(ROOT, "app.manifest.json");
let manifestCommands = new Set<string>();
let manifestScopes: string[] = [];
let manifestEvents: string[] = [];
let manifestOk = true;
try {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
  const bare = (raw: string) => raw.replace(/^\//, "").replace(new RegExp(`^${BRAND.slug}-`), "");
  manifestCommands = new Set((manifest.features?.slash_commands ?? []).map((c) => bare(String(c.command ?? ""))).filter(Boolean));
  manifestScopes = manifest.oauth_config?.scopes?.bot ?? [];
  manifestEvents = (manifest.settings?.event_subscriptions?.bot_events ?? []).filter((e) => !e.startsWith("_"));
} catch (e) {
  manifestOk = false;
  console.error(`manifest: cannot read ${relative(ROOT, manifestPath)}: ${(e as Error).message}`);
}

const MANIFEST_COMMAND_LIMIT = 50;
const WARN_AT = 25;
const errors: string[] = [];
const diff = (label: string, a: Set<string>, b: Set<string>, aName: string, bName: string) => {
  for (const x of a) if (!b.has(x)) errors.push(`${label}: registered in ${aName} but missing from ${bName} — "${x}"`);
  for (const x of b) if (!a.has(x)) errors.push(`${label}: listed in ${bName} but never registered in ${aName} — "${x}"`);
};

diff("command", catalogCommands, registeredCommands, "src/", "the help catalog");
diff("command", registeredCommands, manifestCommands, "src/", "app.manifest.json");
diff("command", catalogCommands, manifestCommands, "the help catalog", "app.manifest.json");
diff("action", declaredActions, registeredActions, "config.ts", "src/");
diff("view", declaredViews, registeredViews, "config.ts", "src/");

if (!manifestOk) errors.push("manifest: app.manifest.json is unreadable");

if (errors.length) {
  console.error(`check:manifest FAILED (${errors.length})\n`);
  for (const e of errors) console.error(`  • ${e}`);
  console.error(`\nRegistered commands (${registeredCommands.size}): ${[...registeredCommands].sort().join(", ")}`);
  console.error(`Catalog (${catalogCommands.size}): ${[...catalogCommands].sort().join(", ")}`);
  console.error(`Manifest (${manifestCommands.size}): ${[...manifestCommands].sort().join(", ")}`);
  process.exit(1);
}

// ─── Scope policy (SPEC §2.4) ───────────────────────────────────────────────
//
// The exact §2.4 table, minus `files:read`: that section marks it optional and recommends linking
// evidence instead of downloading it, and nothing in src/ reads a file. An allowlist rather than a
// denylist is the point — a new scope then has to be *decided*, not noticed six months later when
// someone wonders why the bot can read pinned messages.
const ALLOWED_SCOPES = [
  "app_mentions:read",
  "channels:history",
  "channels:read",
  "chat:write",
  "commands",
  "groups:history",
  "groups:read",
  "im:history",
  "im:write",
  "mpim:history",
  "reactions:read",
  "reactions:write",
  "users:read",
];

// §2.4's "Not required (and must not be requested)" list, verbatim, plus the profile and
// workspace-data scopes that belong to the same decision. These are not "probably unnecessary":
// each is a category of data about minors this bot has no use for.
const SPEC_FORBIDDEN = [
  "channels:join",
  "channels:write.invites",
  "groups:write.invites",
  "users:read.email",
  "chat:write.public",
  "admin.*",
  "pins:*",
  "bookmarks:*",
  "team:read",
];

const BANNED_SCOPES = [
  ...SPEC_FORBIDDEN,
  "users.profile:read",
  "users:read.real_names",
  "files:read",
  "files:write",
  "stars:read",
  "search:read",
  "mpim:read",
  "mpim:write",
];

for (const scope of manifestScopes) {
  const banned = BANNED_SCOPES.some((b) => (b.endsWith("*") ? scope.startsWith(b.slice(0, -1)) : b === scope));
  if (banned) errors.push(`scope: "${scope}" is refused by SPEC §2.4 — it reads personal or workspace data a mentor bot does not need`);
  else if (!ALLOWED_SCOPES.includes(scope)) errors.push(`scope: "${scope}" is not in the SPEC §2.4 table. Either it is unnecessary, or §2.4 needs updating deliberately.`);
}
for (const scope of ALLOWED_SCOPES) if (!manifestScopes.includes(scope)) errors.push(`scope: "${scope}" is in the SPEC §2.4 table but not requested — the help desk or the ticket flow will fail at runtime with "missing_scope"`);
for (const scope of manifestScopes.filter((x) => x.startsWith("users."))) {
  errors.push(`scope: "${scope}" reads user profile data; only "users:read" is authorised`);
}

// Declared events must have a handler, and a handler must have a declared event. A subscription
// with no listener is a silent no-op; a listener with no subscription never fires and looks broken.
const eventRe = /app\.event\(\s*\{?\s*(?:[^,)]*?)?"([a-z_.]+)"/g;
const handled = new Set<string>();
for (const file of sources(SRC)) {
  for (const m of readFileSync(file, "utf8").matchAll(eventRe)) if (m[1]) handled.add(m[1]);
}
// `app.message(...)` is Bolt's matcher over every `message.*` subtype *and* over `app_mention`, so
// one listener legitimately covers six subscriptions. Nothing else is inferred.
const covered = (evt: string) => handled.has(evt) || ((evt.startsWith("message.") || evt === "app_mention") && registersAppMessage);
for (const evt of manifestEvents) if (!covered(evt)) errors.push(`event: manifest subscribes "${evt}" but no handler exists — it will be received and ignored`);
for (const evt of handled) {
  if (evt === "message") continue;
  if (!manifestEvents.includes(evt) && !manifestEvents.some((m) => m.startsWith(`${evt}.`))) {
    errors.push(`event: a handler listens for "${evt}" but the manifest never subscribes to it`);
  }
}

// Command-count and length limits, straight from Slack's manifest reference.
if (manifestCommands.size > MANIFEST_COMMAND_LIMIT) {
  errors.push(`manifest: ${manifestCommands.size} slash commands exceeds Slack's documented maximum of ${MANIFEST_COMMAND_LIMIT} per app.`);
} else if (manifestCommands.size > WARN_AT) {
  console.warn(`  ! manifest declares ${manifestCommands.size} commands. Slack's reference allows ${MANIFEST_COMMAND_LIMIT}, but the app-settings UI has historically refused above ${WARN_AT}. If the import fails, the Utility group is the first thing to move to inline \`${BRAND.inlinePrefix}…\` triggers.`);
}
for (const c of (JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest).features?.slash_commands ?? []) {
  const name = String(c.command ?? "");
  if (name.length > 32) errors.push(`manifest: command "${name}" is ${name.length} characters; Slack's limit is 32.`);
  if (!String(c.description ?? "").trim()) errors.push(`manifest: ${name} has no description — Slack requires one.`);
}
// Socket Mode is the whole transport; interactivity is what makes the ship buttons work.
if ((JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest).settings?.socket_mode_enabled !== true) errors.push("manifest: settings.socket_mode_enabled must be true — Hannes has no public request URL.");
if ((JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest).settings?.interactivity?.is_enabled !== true) errors.push("manifest: settings.interactivity.is_enabled must be true, or no ship button fires.");
if (((JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest).oauth_config?.scopes?.user ?? []).length) errors.push("manifest: no user scopes should be requested. SLACK_USER_TOKEN, when used, is installed separately per deployment.");

if (errors.length) {
  console.error(`\ncheck:manifest FAILED (${errors.length})\n`);
  for (const e of errors) console.error(`  • ${e}`);
  process.exit(1);
}

console.log(
  `check:manifest OK — ${manifestCommands.size} commands (documented array max ${MANIFEST_COMMAND_LIMIT}), ${registeredActions.size} actions, ${registeredViews.size} views, ` +
    `${manifestEvents.length} events, ${manifestScopes.length} bot scopes, no banned scope`,
);
console.log(`Site: ${PROGRAM.site} · prefix \`${BRAND.commandPrefix}\` · inline \`${BRAND.inlinePrefix}\``);
