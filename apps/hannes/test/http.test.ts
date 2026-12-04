import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RAW_BODY, captureRawBody, checkApiKey, rawBody, safeEqual, verifyGithubSignature } from "../src/http/auth.js";
import { runtime } from "../src/runtime.js";
import {
  MAX_BODY_BYTES,
  MAX_QUESTION_CHARS,
  MAX_REASON_CHARS,
  isChannelId,
  isSlackUserId,
  isSupportedGithubEvent,
  validateAsk,
  validateRelayDm,
} from "../src/external/validate.js";

// The in-cluster HTTP surface (SPEC §7.3). Nothing here needs a listening socket: the guards are
// functions over a request-shaped object, which is what makes the two rules that matter testable —
// unconfigured means unavailable, and every secret comparison is constant-time.

const HERE = dirname(fileURLToPath(import.meta.url));
const KEY = "test-api-key-0123456789";
const SECRET = "test-webhook-secret-0123456789";

/** `runtime` is the parsed environment, and these guards read it directly. Set it, run, restore. */
function withCredentials<T>(creds: { apiKey: string | null; githubWebhookSecret: string | null }, fn: () => T): T {
  const saved = { apiKey: runtime.apiKey, githubWebhookSecret: runtime.githubWebhookSecret };
  Object.assign(runtime, creds);
  try {
    return fn();
  } finally {
    Object.assign(runtime, saved);
  }
}

/** The validators return a union; these two helpers make the branch explicit in the test. */
interface Branch<T> {
  value?: T;
  error?: string;
}
function accepted<T>(r: Branch<T>): T {
  assert.equal(r.error, undefined, `refused: ${r.error}`);
  return r.value as T;
}
function refused(r: Branch<unknown>): string {
  assert.notEqual(r.error, undefined, "an invalid request was accepted");
  return r.error as string;
}

const sign = (secret: string, body: Buffer) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

// ─── constant-time compare ──────────────────────────────────────────────────

test("safeEqual compares content, not identity", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("", ""), true);
  // `timingSafeEqual` throws when the buffers differ in length, which would turn a wrong key into a
  // 500. The length check is the guard, so this must come back false rather than blow up.
  assert.equal(safeEqual("short", "much longer secret"), false);
  assert.equal(safeEqual("", "a"), false);
  assert.equal(safeEqual("ünïcøde", "ünïcøde"), true);
  assert.equal(safeEqual("ünïcøde", "unicode"), false);
});

// ─── API key ────────────────────────────────────────────────────────────────

test("an endpoint with no key configured is unavailable, never open", () => {
  // The dangerous default for an optional integration is "no secret set, so nothing to check".
  withCredentials({ apiKey: null, githubWebhookSecret: null }, () => {
    assert.deepEqual(checkApiKey({ headers: {} }), { ok: false, reason: "unconfigured" });
    assert.deepEqual(checkApiKey({ headers: { authorization: `Bearer ${KEY}` } }), { ok: false, reason: "unconfigured" });
  });
});

test("the key is accepted from either header, in either documented form", () => {
  withCredentials({ apiKey: KEY, githubWebhookSecret: null }, () => {
    assert.deepEqual(checkApiKey({ headers: { authorization: `Bearer ${KEY}` } }), { ok: true });
    assert.deepEqual(checkApiKey({ headers: { authorization: KEY } }), { ok: true });
    assert.deepEqual(checkApiKey({ headers: { "x-hannes-key": KEY } }), { ok: true });
    assert.equal(checkApiKey({ headers: { "x-hannes-key": `  ${KEY}  ` } }).ok, true, "surrounding whitespace rejected a good key");
  });
});

test("a wrong, empty or absent key is unauthorized — and says nothing more", () => {
  withCredentials({ apiKey: KEY, githubWebhookSecret: null }, () => {
    for (const headers of [
      {},
      { authorization: "Bearer nope" },
      { authorization: "Bearer " },
      { authorization: KEY.slice(0, -1) },
      { authorization: `${KEY}extra` },
      { "x-hannes-key": KEY.replace(/0/g, "1") },
      { "x-hannes-key": "" },
    ]) {
      const got = checkApiKey({ headers });
      assert.equal(got.ok, false, `accepted ${JSON.stringify(headers)}`);
      assert.equal(got.reason, "unauthorized");
    }
    // A duplicated header arrives as an array from some proxies. The first value is what Node hands
    // to every framework, so it is what gets compared — and the alternative (reject) would break a
    // legitimate caller while telling an attacker nothing they could not work around.
    assert.equal(checkApiKey({ headers: { authorization: [KEY, KEY] } }).ok, true, "an array header was stringified into \"a,b\"");
    assert.equal(checkApiKey({ headers: { authorization: ["nope", KEY] } }).ok, false, "the second value of an array header was accepted");
  });
});

// ─── GitHub webhook signature ───────────────────────────────────────────────

test("a webhook with no secret configured is unavailable, and the reason is internal", () => {
  withCredentials({ apiKey: null, githubWebhookSecret: null }, () => {
    const body = Buffer.from('{"ref":"refs/heads/main"}');
    assert.deepEqual(verifyGithubSignature(body, sign(SECRET, body)), { ok: false, reason: "unconfigured" });
    assert.deepEqual(verifyGithubSignature(body, undefined), { ok: false, reason: "unconfigured" });
  });
});

test("a signature is verified over the bytes it was given", () => {
  withCredentials({ apiKey: null, githubWebhookSecret: SECRET }, () => {
    const body = Buffer.from('{"ref":"refs/heads/main","commits":[{"id":"abc"}]}');
    assert.deepEqual(verifyGithubSignature(body, sign(SECRET, body)), { ok: true });
    // One byte changed after signing.
    const tampered = Buffer.from('{"ref":"refs/heads/other","commits":[{"id":"abc"}]}');
    assert.equal(verifyGithubSignature(tampered, sign(SECRET, body)).reason, "mismatch");
    // Wrong secret, wrong scheme, missing header, empty body.
    assert.equal(verifyGithubSignature(body, sign("other-secret", body)).reason, "mismatch");
    assert.equal(verifyGithubSignature(body, `sha1=${"0".repeat(40)}`).reason, "bad_format");
    assert.equal(verifyGithubSignature(body, "").reason, "bad_format");
    assert.equal(verifyGithubSignature(body, undefined).reason, "bad_format");
    assert.equal(verifyGithubSignature(Buffer.alloc(0), sign(SECRET, Buffer.alloc(0))).ok, true, "an empty body must still verify");
    // A signature of the right prefix but the wrong length is a mismatch, not a crash.
    assert.equal(verifyGithubSignature(body, "sha256=deadbeef").reason, "mismatch");
    // Non-ASCII bytes signed as UTF-8: the HMAC is over bytes, so an escaping difference would fail.
    const unicode = Buffer.from('{"head_commit":{"message":"fix: Glück auf ⛏️"}}');
    assert.equal(verifyGithubSignature(unicode, sign(SECRET, unicode)).ok, true);
  });
});

test("the raw body survives the JSON parser, and its absence is a mismatch not a pass", () => {
  const bytes = Buffer.from('{"a":1, "b":2}');
  const req: Record<string, unknown> = { body: {} };
  let nexted = 0;
  Object.defineProperty(req, "on", {
    value: (event: string, cb: (chunk: Buffer) => void) => {
      if (event === "data") cb(bytes);
      if (event === "end") cb(undefined as unknown as Buffer);
    },
    enumerable: false,
  });
  captureRawBody(req as never, {}, () => nexted++);
  assert.equal(nexted, 1, "middleware did not continue the chain");
  assert.ok(Buffer.isBuffer(req[RAW_BODY]));
  assert.equal(Buffer.compare(rawBody(req), bytes), 0, "the captured bytes are not what arrived");
  // No captured body: fall back to the parsed one so the route reports a mismatch, rather than
  // verifying an empty signature against an empty string and letting the request through.
  const unparsed = rawBody({ body: { hello: "world" } });
  assert.equal(unparsed.toString(), '{"hello":"world"}');
  assert.equal(rawBody(undefined).length, 2, "a missing request must not produce a zero-byte body");
});

test("the webhook route is mounted before the JSON parser (order is the point)", () => {
  // If express.json() runs first it consumes the stream and the route sees an object; re-stringified,
  // that object does not match what GitHub signed, so every legitimate push fails verification while
  // every test that only calls verifyGithubSignature() directly stays green.
  const src = readFileSync(join(HERE, "..", "src", "http", "index.ts"), "utf8");
  const webhook = src.indexOf('http.post("/webhooks/github"');
  const parser = src.indexOf("http.use(express.json(");
  assert.ok(webhook > -1 && parser > -1, "one of the two mounts is gone");
  assert.ok(webhook < parser, "the JSON parser now runs before the webhook route");
});

test("an unconfigured guard answers 503 and a bad key answers 401", () => {
  // Asserted structurally because the distinction is what an operator sees in their own log: 503
  // means "turn this on", 401 means "someone is knocking".
  const src = readFileSync(join(HERE, "..", "src", "http", "index.ts"), "utf8");
  assert.match(src, /reason === "unconfigured"[\s\S]{0,160}status: 503/, "unconfigured no longer maps to 503");
  assert.match(src, /status: 401/, "the unauthorized path no longer maps to 401");
  assert.match(src, /external\.unauthorized/, "an unauthorized call is no longer audited");
});

// ─── external request validation ────────────────────────────────────────────

test("validateAsk needs a question, and caps it before anything expensive runs", () => {
  assert.deepEqual(validateAsk({ question: "How much ore per hour?" }), {
    value: { question: "How much ore per hour?", fresh: false },
  });
  assert.equal(accepted<{ fresh: boolean }>(validateAsk({ question: "How much ore per hour?", fresh: true })).fresh, true);
  refused(validateAsk(null));
  refused(validateAsk("a string"));
  refused(validateAsk({}));
  refused(validateAsk({ question: "   " }));
  refused(validateAsk({ question: 42 }));
  const long = "ore ".repeat(400);
  const err = refused(validateAsk({ question: long }));
  assert.match(err, new RegExp(String(MAX_QUESTION_CHARS)), "the error must state the limit");
  assert.match(err, new RegExp(String(long.length)), "the error must state how far over it the caller was");
});

test("a question pasted out of Slack is cleaned, not refused", () => {
  // An API caller copying a message should get an answer. Rejecting `<@U…>` would be a 400 about
  // syntax they never typed.
  const got = accepted<{ question: string; fresh: boolean }>(validateAsk({ question: "<@U0123456789> how much ore\nper hour?" }));
  assert.doesNotMatch(got.question, /</, "markup survived");
  assert.doesNotMatch(got.question, /\n/, "newlines survived into a log line");
  assert.match(got.question, /how much ore per hour/);
  // A message that is *only* markup is not a question.
  refused(validateAsk({ question: "<!channel>" }));
});

test("the relay only ever accepts a user id, never a channel or a token", () => {
  // This is the identity guard: a channel id handed to `chat.postMessage` addresses the workspace,
  // which is the incident the whole endpoint exists to avoid.
  assert.equal(isSlackUserId("U0123456789"), true);
  assert.equal(isSlackUserId("W0123456789"), true);
  for (const bad of ["C0123456789", "D0123456789", "u0123456789", "U123", "U012345678901234", "<@U0123456789>", "", null, undefined, 42, {}, "@here"]) {
    assert.equal(isSlackUserId(bad), false, `${JSON.stringify(bad)} accepted as a user id`);
  }
  assert.equal(isChannelId("C0123456789"), true);
  for (const bad of ["U0123456789", "channel:loadout", "loadout-help", "c0123456789", null]) {
    assert.equal(isChannelId(bad), false, `${JSON.stringify(bad)} accepted as a channel id`);
  }
});

test("a relay DM cannot carry a mention, a markup token or an unbounded body", () => {
  const base = { user_id: "U0123456789", message: "Your ship needs a demo link." };
  assert.deepEqual(validateRelayDm(base), { value: { userId: "U0123456789", message: "Your ship needs a demo link." } });
  refused(validateRelayDm({ ...base, user_id: "C0123456789" }));
  refused(validateRelayDm({ ...base, message: "ping <@U9999999999>" }));
  refused(validateRelayDm({ ...base, message: "everyone: @channel" }));
  refused(validateRelayDm({ ...base, message: "see <!here>" }));
  refused(validateRelayDm({ ...base, message: "" }));
  refused(validateRelayDm({ ...base, message: "x".repeat(MAX_REASON_CHARS + 1) }));
  // `ship_id` is normalised to upper case but must still look like a ship.
  assert.equal(accepted<{ shipId?: string }>(validateRelayDm({ ...base, ship_id: "s-7" })).shipId, "S-7");
  refused(validateRelayDm({ ...base, ship_id: "banana" }));
  assert.equal(accepted<{ shipId?: string }>(validateRelayDm({ ...base, ship_id: "" })).shipId, undefined, "an empty id became a field");
  refused(validateRelayDm(null));
});

test("body size is capped before parsing", () => {
  // One large POST must not become one large allocation, so the limit is on the route, not on a
  // field. 32 kB is generous for these four endpoints and tiny next to an attacker's default.
  assert.equal(MAX_BODY_BYTES, 32 * 1024);
  const src = readFileSync(join(HERE, "..", "src", "http", "index.ts"), "utf8");
  assert.match(src, /limit: `\$\{Math\.floor\(MAX_BODY_BYTES \/ 1024\)\}kb`/, "the route no longer derives its limit from the constant");
});

test("only subscribed GitHub events get through, and the rest are acknowledged", () => {
  const allowed = ["push"] as const;
  assert.equal(isSupportedGithubEvent("push", allowed), true);
  assert.equal(isSupportedGithubEvent("pull_request", allowed), false);
  assert.equal(isSupportedGithubEvent(undefined, allowed), false);
  assert.equal(isSupportedGithubEvent("PUSH", allowed), false, "event names are case-sensitive on the wire");
  assert.equal(isSupportedGithubEvent(["push"], allowed), false);
});
