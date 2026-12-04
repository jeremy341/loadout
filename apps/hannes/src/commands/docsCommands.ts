// Docs commands (SPEC §2.1 "Docs and memory"): ask, sources, docs, status, toolbelt.
//
// `/hannes-status` is deliberately **not** a hand-written paragraph. The one question people
// actually ask — has it opened, when does it start — is the question §4.6 says must never be
// answered from memory, so the command routes it through the same pinned, corpus-grounded
// answer as `/hannes-ask`. The day the docs page changes, the command changes with it, which
// is the whole point of building it this way.

import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { BRAND, PROGRAM } from "../config.js";
import { answerQuestion } from "../docs/answer.js";
import { cacheStats, reapStaleRows } from "../docs/cache.js";
import { fetchModeLabel, getIndex, getIndexMeta, indexReady, refreshIndex } from "../docs/store.js";
import { FACT_SPECS, unavailableKeys, loadFacts, factNumber } from "../loadout/facts.js";
import { calculatorHealth } from "../loadout/calculators.js";
import { matchSupplement, renderSupplement, SUPPLEMENT } from "../ai/supplement.js";
import { bump } from "../stats.js";
import { audit } from "../audit.js";
import { isAdmin } from "../slack/access.js";
import { truncate } from "../slack/escape.js";
import { cmdName, Cmd, requireAdmin, say } from "./common.js";
import { STATUS_URL } from "./shared.js";

/** `/hannes-ask [question]` — docs-grounded, cited, honest when the docs are silent. */
app.command(cmdName("ask"), async ({ command, ack, respond, client }) => {
  await ack();
  const c: Cmd = { command, respond, client };
  const question = (command.text ?? "").trim();
  if (question.length < 4) {
    await say(c, "Ask me an actual question, e.g. `/hannes-ask how much ore is an hour`.");
    return;
  }
  if (!indexReady()) {
    await say(c, `The ${PROGRAM.name} docs index isn't loaded in this process yet, so I can't answer from it. ${INDEX_HELP}`);
    return;
  }
  const res = await answerQuestion({ question, askerId: command.user_id, fresh: /--fresh\b/i.test(question) });
  await say(c, renderAnswer(res));
});

const INDEX_HELP = `Run ${cmdName("sources")} to see the index state, or ask a helper to run ${cmdName("docs")} refresh.`;

/**
 * The one renderer, shared by `/hannes-ask` and the help-channel hook, so a cached answer and
 * a live one cannot look different depending on which path served them.
 */
export function renderAnswer(res: Awaited<ReturnType<typeof answerQuestion>>): string {
  const citeLine = res.citations.length ? res.citations.map((u) => `<${PROGRAM.site}${u}|${u.replace("/docs/", "")}>`).join(" · ") : "";
  const head = res.kind === "no_answer" ? "" : `*${PROGRAM.name}* — from the docs${res.cached ? " (cached)" : ""}`;
  const parts = [
    head,
    res.text,
    citeLine ? `📄 ${citeLine}` : "",
    res.kind === "no_answer"
      ? `The docs don't cover this, so I'm not going to guess. Ask in ${runtime.helpChannel ? `<#${runtime.helpChannel}>` : `#${PROGRAM.helpChannelName}`} — a human answer there is better than my invented one.`
      : "",
    ...res.notes,
    res.kind === "supplement" ? "" : `Everything the docs mark draft can still change: ${PROGRAM.site}${STATUS_URL}`,
  ].filter(Boolean);
  return truncate(parts.join("\n\n"), 3500);
}

/** `/hannes-ask --fresh` should also bypass the write-through of a filtered answer. */
app.command(cmdName("sources"), async ({ command, ack, respond, client }) => {
  await ack();
  const c: Cmd = { command, respond, client };
  const meta = getIndexMeta();
  const idx = getIndex();
  const cache = cacheStats();
  const f = await loadFacts().catch(() => null);
  const missing = f ? unavailableKeys(f) : FACT_SPECS.map((spec) => spec.key);
  await say(c, [
    `*${BRAND.name}'s sources*`,
    `Index: ${meta.hash ? meta.hash.slice(0, 12) : "none"} — ${meta.documentCount} documents, ${meta.pageCount} pages.`,
    `Fetched: ${meta.fetchedAt ? new Date(meta.fetchedAt).toISOString() : "never"} · ready: ${indexReady() ? "yes" : "no"}`,
    `Fetch mode: ${fetchModeLabel()}`,
    `Corpus: ${PROGRAM.searchIndex}`,
    `Sections in the index: ${idx?.documentCount ?? 0} entries`,
    `Answer cache: ${cache.size} rows, ${cache.hits}/${cache.hits + cache.misses} hits (${Math.round(cache.hitRate * 100)}%), ${cache.refused} refused as uncacheable`,
    `Runtime facts read from the docs: ${FACT_SPECS.length - missing.length} of ${FACT_SPECS.length}${missing.length ? ` — not readable: ${missing.join(", ")}` : ""}.`,
    `Nothing outside the ${PROGRAM.name} site is quoted. Pinned and supplement lists only point back to it: ${PROGRAM.docs}.`,
    `Commands whose numbers depend on a fact that failed to read refuse instead of guessing — run ${cmdName("ore")} or ${cmdName("price")} to see which.`,
    `Fetch mode: ${fetchModeLabel()}.`,
    // The one line that stops "so is this the real rule?" — sources are the published docs,
    // marked draft, and the bot says which numbers it could not read.
    `Every page is marked draft by the site itself, so treat any figure here as current-as-of-today.`,
  ]
    .filter(Boolean)
    .join("\n"));
});

/** `/hannes-docs refresh` — admin only: it clears the cache everyone else relies on. */
app.command(cmdName("docs"), async ({ command, ack, respond, client }) => {
  await ack();
  const c: Cmd = { command, respond, client };
  const arg = (command.text ?? "").trim().toLowerCase();
  if (arg === "refresh") {
    if (!(await requireAdmin(c, "docs.refresh"))) return;
    const meta = await refreshIndex(true);
    const reaped = meta.hash ? await reapStaleRows(meta.hash) : 0;
    void audit({ action: "docs.refresh", slackId: command.user_id, result: "ok", meta: { hash: meta.hash.slice(0, 12), reaped } }, true);
    await say(c, `Refreshed: ${meta.documentCount} documents, ${meta.pageCount} pages, hash ${meta.hash.slice(0, 12)}. ${reaped} cached answers dropped as stale.`);
    bump("docsRefreshes");
    return;
  }
  await say(c, [
    `Docs state: ${indexReady() ? "loaded" : "not loaded"} — ${getIndex()?.documentCount ?? 0} index entries across ${getIndexMeta().pageCount} pages.`,
    `Fetch mode: ${fetchModeLabel()}.`,
    `Sub-commands: \`${cmdName("docs")} refresh\` (admin).`,
    `The corpus is the published site: ${PROGRAM.docs}.`,
  ].join("\n"));
});

/**
 * `/hannes-status` — the pinned status question, answered from the corpus.
 *
 * No line of program status is written in this file. If the index is down, the command says
 * it cannot answer rather than falling back to a remembered sentence, because a stale status
 * paragraph is precisely the thing that gets screenshotted.
 */
app.command(cmdName("status"), async ({ command, ack, respond, client }) => {
  await ack();
  const c: Cmd = { command, respond, client };
  if (!indexReady()) {
    await say(c, `I can't state ${PROGRAM.name}'s status without the docs index — it isn't loaded in this process, and I'm not going to answer that question from memory. ${INDEX_HELP}`);
    return;
  }
  const res = await answerQuestion({ question: "Is LOADOUT open yet, and is there a start date?", askerId: command.user_id });
  if (res.kind === "no_answer") {
    await say(c, `The docs page about status didn't answer that, so I won't either. Ask in ${runtime.helpChannel ? `<#${runtime.helpChannel}>` : `#${PROGRAM.helpChannelName}`}.`);
    return;
  }
  await say(c, renderAnswer(res));
});

/**
 * `/hannes-toolbelt` — the curated supplement, always labelled.
 *
 * This is the one place Hannes says something the docs don't, so §5.7 requires the label and the
 * "provisional" flag on every render — and requires that the label be true, which is why an entry
 * whose own `verifyUrl` is a Docs page is labelled "provisional", not "not in the Docs".
 * `lastVerified` is deliberately *not* rendered: a date in a bot reply reads as a published schedule
 * (§0.5), and `sanitizeAIOutput`'s `\d{4}-\d{2}-\d{2}` rule would drop the whole answer anyway.
 * `matchSupplement` decides the entry from the argument; with no argument it lists what exists rather
 * than inventing a default.
 */
app.command(cmdName("toolbelt"), async ({ command, ack, respond, client }) => {
  await ack();
  const c: Cmd = { command, respond, client };
  const arg = (command.text ?? "").trim();
  if (!arg) {
    await say(c, [
      `*Toolbelt* — ${BRAND.name}'s curated notes on mechanics the ${PROGRAM.name} docs do not carry. These are Hannes' own notes, not ${PROGRAM.name} rules, and each one says where it came from and what is still unsettled.`,
      ...SUPPLEMENT.map((s) => `• \`${s.id}\` — ${s.source}`),
      `Use \`${cmdName("toolbelt")} <name>\` for one of them. Nothing here overrides ${PROGRAM.docs}.`,
    ].join("\n"));
    return;
  }
  const entry = matchSupplement(arg);
  if (!entry) {
    await say(c, `No toolbelt entry for "${truncate(arg, 60)}". Available: ${SUPPLEMENT.map((s) => s.id).join(", ")}.`);
    return;
  }
  await say(c, renderSupplement(entry));
});

/** A fact the docs don't publish, phrased the way §6.1 requires: not published, not zero. */
export async function factOrUnavailable(key: string): Promise<{ value: number | null; note?: string }> {
  const f = await loadFacts();
  const v = factNumber(f, key);
  if (v !== null) return { value: v };
  return { value: null, note: `That figure isn't readable from the docs page right now, so I have no number to give you.` };
}
