import { test } from "node:test";
import assert from "node:assert/strict";
import { adminIds, httpsUrl, isSlackAdmin, num, readEnv, requireSlackEnv, validateEnv } from "../src/env.js";
import { PROGRAM } from "../src/config.js";

// Fail-closed environment parsing (SPEC §8.1). Every case here is a way a deployment goes wrong that
// the process should refuse out loud rather than discover at 02:00 while nobody is watching:
//
//   • a REQUIRED variable missing  → startup stops, with the name in the message;
//   • a FEATURE-GATE variable missing → the feature is off, never "open to everything";
//   • a TUNABLE out of range       → clamped (a bad digest hour must not stop the bot).

const OK_SLACK = { SLACK_BOT_TOKEN: "xoxb-test", SLACK_APP_TOKEN: "xapp-test" };

test("num falls back on empty, not on zero", () => {
  assert.equal(num({}, "X", 7), 7);
  assert.equal(num({ X: "" }, "X", 7), 7);
  assert.equal(num({ X: "   " }, "X", 7), 7, "whitespace is unset, not a crash");
  // "0" is a legitimate value for several of these. Treating it as unset would silently raise a
  // configured zero back to the default, which is the kind of bug nobody notices for a month.
  assert.equal(num({ X: "0" }, "X", 7), 0);
  assert.equal(num({ X: " 42 " }, "X", 7), 42);
  assert.equal(num({ X: "2.5" }, "X", 1), 2.5);
});

test("num rejects what it cannot use", () => {
  assert.throws(() => num({ X: "ten" }, "X", 1), /must be a number/);
  assert.throws(() => num({ X: "1e5" }, "X", 1, { max: 1000 }), /must be <= 1000/);
  assert.throws(() => num({ X: "-1" }, "X", 1, { min: 0 }), /must be >= 0/);
  assert.throws(() => num({ X: "Infinity" }, "X", 1), /must be a number/, "Infinity is not finite");
});

test("num clamps instead of throwing when the caller says the value is cosmetic", () => {
  // The compact hour/minute are the two knobs where a bad value must delay a digest, not stop a bot.
  assert.equal(num({ X: "99" }, "X", 0, { min: 0, max: 23, clamp: true }), 23);
  assert.equal(num({ X: "-5" }, "X", 5, { min: 0, max: 59, clamp: true }), 0);
  assert.equal(num({ X: "nonsense" }, "X", 5, { min: 0, max: 59, clamp: true }), 5);
});

test("admin IDs: present-but-empty means nobody, malformed means refuse", () => {
  assert.equal(adminIds({}).size, 0);
  assert.equal(adminIds({ SLACK_ADMIN_USER_IDS: "" }).size, 0);
  assert.equal(adminIds({ SLACK_ADMIN_USER_IDS: "  " }).size, 0);
  assert.deepEqual([...adminIds({ SLACK_ADMIN_USER_IDS: "U0123456789, UW987654321" })], ["U0123456789", "UW987654321"]);
  assert.equal(adminIds({ SLACK_ADMIN_USER_IDS: "U0123456789,U0123456789" }).size, 1, "a duplicate became two entries");
  // A typo here would otherwise read as "the admin list worked" while granting power to nobody.
  assert.throws(() => adminIds({ SLACK_ADMIN_USER_IDS: "bob" }), /malformed ID/);
  assert.throws(() => adminIds({ SLACK_ADMIN_USER_IDS: "U0123456789,@someone" }), /malformed ID/);
  assert.throws(() => adminIds({ SLACK_ADMIN_USER_IDS: "u0123456789" }), /malformed ID/, "lowercase is not a Slack id");
});

test("isSlackAdmin is total: null, empty and unknown all say no", () => {
  const env = { SLACK_ADMIN_USER_IDS: "U0123456789" };
  assert.equal(isSlackAdmin("U0123456789", env), true);
  assert.equal(isSlackAdmin("U9999999999", env), false);
  assert.equal(isSlackAdmin("", env), false);
  assert.equal(isSlackAdmin(null, env), false);
  assert.equal(isSlackAdmin(undefined, env), false);
  // No admins configured: nobody is an admin, and that must not throw.
  assert.equal(isSlackAdmin("U0123456789", {}), false);
});

test("channel gates are null when unset and refuse a name when set", () => {
  const off = readEnv({});
  // "Unset" has to mean "feature off", and a null channel is what every call site checks. An empty
  // string would be truthy-adjacent and a post to "" fails in a way that looks like a Slack outage.
  assert.equal(off.helpChannel, null);
  assert.equal(off.mainChannel, null);
  assert.equal(off.shipsChannel, null);
  assert.equal(off.logsChannel, null);
  assert.equal(off.welcomeChannel, null);
  assert.equal(off.trainingChannel, null);
  // A channel *name* is not an id, and the bot has no channels:join scope to resolve one with
  // (SPEC §2.4), so accepting "loadout-help" here would be a startup that fails on the first post.
  assert.throws(() => readEnv({ HANNES_HELP_CHANNEL: "loadout-help" }), /not a channel ID/);
  assert.throws(() => readEnv({ HANNES_LOGS_CHANNEL_ID: "C123" }), /not a channel ID/);
  assert.equal(readEnv({ HANNES_HELP_CHANNEL: "C0123456789" }).helpChannel, "C0123456789");
  // A DM id is a valid destination for the relay and is accepted on purpose.
  assert.equal(readEnv({ HANNES_LOGS_CHANNEL_ID: "D0123456789" }).logsChannel, "D0123456789");
});

test("httpsUrl keeps the scheme honest and strips a trailing slash", () => {
  assert.equal(httpsUrl({}, "U", "https://loadout.dino.icu"), "https://loadout.dino.icu");
  assert.equal(httpsUrl({ U: "https://loadout.dino.icu/" }, "U", "https://x.test"), "https://loadout.dino.icu");
  assert.equal(httpsUrl({ U: "https://a.test//" }, "U", "https://x.test"), "https://a.test");
  assert.throws(() => httpsUrl({ U: "http://a.test" }, "U", "https://x.test"), /must be https/);
  // The documented escape hatch, and only outside production.
  assert.equal(httpsUrl({ U: "http://localhost:8080", HANNES_ALLOW_INSECURE_DOCS: "1" }, "U", "https://x.test"), "http://localhost:8080");
  assert.throws(
    () => httpsUrl({ U: "http://localhost:8080", HANNES_ALLOW_INSECURE_DOCS: "1", NODE_ENV: "production" }, "U", "https://x.test"),
    /may not be http/,
    "the escape hatch leaked into production",
  );
  assert.throws(() => httpsUrl({ U: "not a url" }, "U", "https://x.test"), /must be https/);
});

test("the docs default is the program site, from one place", () => {
  const env = readEnv({});
  assert.equal(env.docs.baseUrl, PROGRAM.site);
  assert.equal(env.docs.landingUrl, PROGRAM.site);
  assert.equal(env.docs.indexPath, `${PROGRAM.site}/docs/search-index.json`);
  // A deployment that overrides the base URL must move the index with it, or the bot reads one
  // site's rules to answer about another.
  const moved = readEnv({ HANNES_DOCS_BASE_URL: "https://docs.example.test" });
  assert.equal(moved.docs.indexPath, "https://docs.example.test/docs/search-index.json");
});

test("tunables default to the values SPEC §8 documents", () => {
  const env = readEnv({});
  assert.equal(env.port, 3000);
  assert.equal(env.docs.refreshMs, 360 * 60_000);
  assert.equal(env.docs.pageTtlMs, 360 * 60_000);
  assert.equal(env.docs.fetchPages, true);
  assert.equal(env.docs.maxPageFetches, 3);
  assert.equal(env.docs.minScore, 2);
  assert.equal(env.docs.topK, 6);
  assert.equal(env.docs.maxChars, 12000);
  assert.equal(env.docs.qaOverlap, 0.85);
  assert.equal(env.githubBranch, "main");
  assert.equal(env.deleteEmoji, "x");
  assert.equal(env.dmDailyLimit, 1000);
  assert.equal(env.compactHour, 0);
  assert.equal(env.compactMinute, 5);
  assert.equal(env.logLevel, "info");
  assert.equal(env.apiKey, null);
  assert.equal(env.githubWebhookSecret, null);
  assert.equal(env.openrouterKey, null);
  assert.equal(env.braveKey, null);
  assert.equal(env.userToken, null);
});

test("the compact timezone default is the program's own", () => {
  // SPEC Q12: Pixl shipped Europe/Paris because its organisers were in France. LOADOUT is the
  // Ruhrgebiet, so the default is Berlin. Same UTC offset, so this is a reporting fact about the
  // deployment rather than a schedule change — which is exactly why it needs a test to stay put.
  assert.equal(readEnv({}).compactTz, "Europe/Berlin");
  assert.equal(readEnv({ HANNES_COMPACT_TZ: "UTC" }).compactTz, "UTC");
});

test("an out-of-range schedule is clamped, not fatal", () => {
  const env = readEnv({ HANNES_COMPACT_HOUR: "99", HANNES_COMPACT_MINUTE: "-4" });
  assert.equal(env.compactHour, 23);
  assert.equal(env.compactMinute, 0);
  // A non-numeric hour falls back too — stopping the bot over a digest schedule is the wrong
  // trade — but it has to say so, because otherwise a typo runs the digest at the default time and
  // every log line looks healthy.
  const seen: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => seen.push(a.join(" "));
  try {
    assert.equal(readEnv({ HANNES_COMPACT_HOUR: "abc" }).compactHour, 0);
    assert.equal(readEnv({ HANNES_COMPACT_MINUTE: "400" }).compactMinute, 59);
  } finally {
    console.warn = warn;
  }
  assert.equal(seen.length, 2, `clamping was silent: ${JSON.stringify(seen)}`);
  assert.ok(seen.some((l) => /HANNES_COMPACT_HOUR/.test(l)), "the message must name the variable");
  assert.ok(seen.some((l) => /not a number/.test(l)), "the message must say what was wrong");
});

test("an unknown log level is refused rather than silently printed", () => {
  assert.equal(readEnv({ HANNES_LOG_LEVEL: "debug" }).logLevel, "debug");
  assert.throws(() => readEnv({ HANNES_LOG_LEVEL: "shout" }), /HANNES_LOG_LEVEL must be debug\|info\|warn\|error/);
});

test("requireSlackEnv names every missing token at once", () => {
  assert.throws(() => requireSlackEnv({}), /missing SLACK_BOT_TOKEN, SLACK_APP_TOKEN/);
  assert.throws(() => requireSlackEnv({ SLACK_BOT_TOKEN: "xoxb-x" }), /missing SLACK_APP_TOKEN/);
  assert.throws(() => requireSlackEnv({ SLACK_APP_TOKEN: "xapp-x" }), /missing SLACK_BOT_TOKEN/);
  // Socket Mode needs an app-level token specifically; a second bot token looks right and fails per
  // connection, which is the worst possible time to discover it.
  assert.throws(() => requireSlackEnv({ ...OK_SLACK, SLACK_APP_TOKEN: "xoxb-wrong" }), /app-level token \(xapp-/);
  assert.throws(() => requireSlackEnv({ ...OK_SLACK, SLACK_BOT_TOKEN: "xoxp-wrong" }), /bot token \(xoxb-\)/);
  assert.deepEqual(requireSlackEnv(OK_SLACK), { token: "xoxb-test", appToken: "xapp-test" });
});

test("validateEnv collects every problem instead of stopping at the first", () => {
  const problems = validateEnv({});
  assert.ok(problems.length >= 2, JSON.stringify(problems));
  assert.ok(problems.some((p) => /SLACK_BOT_TOKEN/.test(p)), "the token problem is missing");
  assert.ok(problems.some((p) => /DATABASE_URL/.test(p)), "the database problem is missing");
  // One line per problem is what makes a fresh deploy a single edit instead of five restarts.
  const worse = validateEnv({ ...OK_SLACK, DATABASE_URL: "", SLACK_ADMIN_USER_IDS: "nope" });
  assert.ok(worse.some((p) => /DATABASE_URL/.test(p)));
  assert.ok(worse.some((p) => /malformed ID/.test(p)));
  const clean = validateEnv({ ...OK_SLACK, DATABASE_URL: "postgres://db.internal:5432/hannes" });
  assert.deepEqual(clean, [], clean.join(" | "));
});
