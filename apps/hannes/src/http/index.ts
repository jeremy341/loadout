import type { Request, Response } from "express";
import express from "express";
import { app, http } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { checkApiKey, rawBody, verifyGithubSignature } from "./auth.js";
import { isSupportedGithubEvent, MAX_BODY_BYTES, validateAsk, validateRelayDm } from "../external/validate.js";
import { relayDm } from "../external/dmRelay.js";
import { answerQuestion } from "../docs/answer.js";
import { indexReady } from "../docs/store.js";
import { dbEnabled } from "../db/client.js";
import { aiEnabled } from "../ai/client.js";
import { jobBacklog, jobsEnabled } from "../jobs.js";
import { getShip, listShips } from "../ships/store.js";
import { BRAND, PROGRAM } from "../config.js";
import { audit } from "../audit.js";
import { isAdmin } from "../slack/access.js";

// The in-cluster HTTP surface (SPEC §7.3): `/healthz`, `/api/external/*`, `/webhooks/github`.
//
// Nothing here is Slack-facing — Slack reaches Hannes over Socket Mode, which is outbound. These
// routes exist for the orchestrator's health probe, for the program site's "ask the docs" box, and
// for the docs-repo push webhook that tells a channel when the rules changed.
//
// Two rules the whole file follows:
//   * An unconfigured integration answers 503 and does no work. A missing API key must never mean
//     "open", and a missing webhook secret must never mean "trust the payload".
//   * No route returns a secret, an env value, or another person's data. `/healthz` reports
//     capability booleans and counts, because its consumer is a liveness probe, not a human. The
//     ship endpoints report status and numbers, never the builder's own words.

const startedAt = Date.now();
const GITHUB_EVENTS = ["push"] as const;

function json(res: Response, status: number, body: Record<string, unknown>): void {
  res.status(status).json(body);
}

/** Same refusal shape for every guard, so a caller can branch on `error` alone. */
function guard(req: Request): { ok: true } | { ok: false; status: number; body: Record<string, unknown> } {
  const auth = checkApiKey(req);
  if (auth.ok) return { ok: true };
  if (auth.reason === "unconfigured") {
    return { ok: false, status: 503, body: { error: "unconfigured", hint: "Set HANNES_API_KEY to enable this endpoint." } };
  }
  void audit({ action: "external.unauthorized", slackId: null, result: "denied" }, isAdmin(null));
  return { ok: false, status: 401, body: { error: "unauthorized" } };
}

export function mountHttp(): void {
  // ORDER IS THE POINT. GitHub signs the raw request bytes, so this route must be registered
  // before the global JSON parser: `express.json()` would otherwise consume the stream and hand
  // the route an object, and re-stringifying that object does not match what was signed, so every
  // legitimate push would fail verification.
  http.post("/webhooks/github", express.raw({ type: () => true, limit: `${Math.floor(MAX_BODY_BYTES / 1024)}kb` }), githubWebhook);

  http.use(express.json({ limit: `${Math.floor(MAX_BODY_BYTES / 1024)}kb` }));

  http.get("/healthz", async (_req: Request, res: Response) => {
    // A health probe must not be able to take the process down, so everything is caught.
    try {
      const backlog = jobsEnabled() ? await jobBacklog() : null;
      const body = {
        ok: true,
        bot: BRAND.slug,
        uptime_s: Math.round((Date.now() - startedAt) / 1000),
        checks: {
          database: dbEnabled(),
          docs_index: indexReady(),
          ai: aiEnabled(),
          jobs: backlog ? { enabled: true, pending: backlog.pending, oldest_due_s: backlog.oldest_due_s } : { enabled: false },
          channels: { help: Boolean(runtime.helpChannel), ships: Boolean(runtime.shipsChannel) },
        },
        // Readiness for *answering*, not merely for serving: with an empty index every question
        // would be refused, and an operator should see that as not-ready.
        ready: indexReady(),
      };
      json(res, body.ready ? 200 : 503, body);
    } catch (e) {
      json(res, 500, { ok: false, error: (e as Error).message.slice(0, 200) });
    }
  });

  http.post("/api/external/ask", async (req: Request, res: Response) => {
    const g = guard(req);
    if (!g.ok) return json(res, g.status, g.body);
    const v = validateAsk(req.body);
    if ("error" in v) return json(res, 400, { error: v.error });
    if (!indexReady()) return json(res, 503, { error: "index_not_ready", hint: "The docs index has not been built yet." });
    try {
      const answer = await answerQuestion({ question: v.value.question, fresh: v.value.fresh });
      json(res, 200, {
        answer: answer.text,
        kind: answer.kind,
        grounded: answer.kind === "docs" || answer.kind === "conflict",
        cached: answer.cached,
        citations: answer.citations.map((u) => `${PROGRAM.site}${u}`),
        // A non-answer is returned as itself. A caller that renders "the docs don't cover this" as
        // an empty answer is making a product decision, not reading ours.
        reason: answer.reason ?? null,
        notes: answer.notes,
      });
    } catch (e) {
      json(res, 502, { error: "answer_failed", detail: (e as Error).message.slice(0, 200) });
    }
  });

  http.get("/api/external/ships", async (req: Request, res: Response) => {
    const g = guard(req);
    if (!g.ok) return json(res, g.status, g.body);
    if (!dbEnabled()) return json(res, 503, { error: "database_unavailable" });
    const { status, limit } = req.query as Record<string, string | undefined>;
    const rows = await listShips({ ...(status ? { status: status as never } : {}), limit: Math.min(Number(limit ?? 50) || 50, 200) });
    // Aggregate counts only, and no author ids: this answers "how much rehearsal traffic has the
    // lab seen", which does not need to know who any of it belongs to.
    json(res, 200, {
      total: rows.length,
      by_status: rows.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {}),
      rehearsal: true,
      note: `${PROGRAM.name} submissions have not opened. These are rehearsal records, not submissions.`,
    });
  });

  http.get("/api/external/ship/:id", async (req: Request, res: Response) => {
    const g = guard(req);
    if (!g.ok) return json(res, g.status, g.body);
    const ship = await getShip(String(req.params.id ?? "").toUpperCase());
    if (!ship) return json(res, 404, { error: "not_found" });
    json(res, 200, {
      id: ship.id,
      status: ship.status,
      track: ship.track,
      claimed_hours: ship.claimed_hours,
      approved_hours: ship.approved_hours,
      submitted_at: ship.submitted_at,
      decided_at: ship.decided_at,
      rehearsal: true,
    });
  });

  http.post("/api/external/dm", async (req: Request, res: Response) => {
    const g = guard(req);
    if (!g.ok) return json(res, g.status, g.body);
    const v = validateRelayDm(req.body);
    if ("error" in v) return json(res, 400, { error: v.error });
    // `message` is the caller's field name; internally it is a `reason`, which is what it is.
    const out = await relayDm({
      userId: v.value.userId,
      reason: v.value.message,
      ...(v.value.shipId ? { shipId: v.value.shipId } : {}),
      source: "api",
    });
    json(res, out.status, out.body);
  });

  // Registered last, so nothing above is shadowed. A wrong path is a 404, never the health payload.
  http.use((_req: Request, res: Response) => json(res, 404, { error: "not_found" }));
}

async function githubWebhook(req: Request, res: Response): Promise<void> {
    const check = verifyGithubSignature(rawBody(req), req.header("x-hub-signature-256"));
    if (!check.ok) {
      // The reason is logged, not returned: whether a secret is configured, and what shape the
      // header arrived in, is information about the guard.
      console.warn(JSON.stringify({ webhook_rejected: true, reason: check.reason }));
      return json(res, check.reason === "unconfigured" ? 503 : 401, { error: check.reason === "unconfigured" ? "unconfigured" : "unauthorized" });
    }
    if (!isSupportedGithubEvent(req.header("x-github-event"), GITHUB_EVENTS)) return json(res, 202, { ignored: true, reason: "event_not_subscribed" });

    let payload: GithubPush;
    try {
      payload = JSON.parse(rawBody(req).toString("utf8") || "{}") as GithubPush;
    } catch {
      return json(res, 400, { error: "bad_json" });
    }
    const branch = (payload.ref ?? "").replace("refs/heads/", "");
    if (branch !== runtime.githubBranch) return json(res, 202, { ignored: true, reason: "branch_not_tracked", branch });
    const commits = payload.commits ?? [];
    if (!commits.length) return json(res, 202, { ignored: true, reason: "no_commits" });
    if (!runtime.githubNotifyChannel) {
      return json(res, 503, { error: "unconfigured", hint: "Set GITHUB_NOTIFY_CHANNEL to announce docs changes." });
    }

    const repo = payload.repository?.full_name ?? "the docs repository";
    const lines = commits.slice(0, 5).map((c) => {
      // First line only, capped: a commit body can be a whole document, and this is a channel
      // notification, not a changelog.
      const msg = String(c.message ?? "").split("\n")[0].slice(0, 120);
      return `• <https://github.com/${repo}/commit/${c.id}|${msg}>${c.author?.name ? ` _(${c.author.name})_` : ""}`;
    });
    const more = commits.length > 5 ? `\n…and ${commits.length - 5} more` : "";
    try {
      await app.client.chat.postMessage({
        channel: runtime.githubNotifyChannel,
        text: `*${PROGRAM.name} docs changed* on \`${branch}\`\n${lines.join("\n")}${more}\n\n_The answer index and the calculators refresh on their own schedule; ${BRAND.name} will use the new text at the next refresh._`,
        unfurl_links: false,
        unfurl_media: false,
      });
      json(res, 200, { notified: true, commits: commits.length });
    } catch (e) {
      json(res, 502, { error: "notify_failed", detail: (e as Error).message.slice(0, 200) });
    }
}

interface GithubPush {
  ref?: string;
  commits?: { id?: string; message?: string; author?: { name?: string } }[];
  repository?: { full_name?: string };
  pusher?: { name?: string };
}

export function startHttp(): void {
  mountHttp();
  http.listen(runtime.port, () => {
    console.log(`[http] :${runtime.port} — /healthz up, external API ${runtime.apiKey ? "enabled" : "disabled (no HANNES_API_KEY)"}, GitHub webhook ${runtime.githubWebhookSecret ? "enabled" : "disabled (no GITHUB_WEBHOOK_SECRET)"}`);
  });
}
