// Staff lookup and purge of a person's memory, by direct message (W2.2). Bot admins only, and a reason is required.
// Order: the admin check, the target and reason, then the platform. A refused attempt is audited as "denied" with a short code, and a
// failed one as "error". A successful lookup is audited by the platform (its view row names the viewer, the person and the reason), so the
// bot writes a row for a lookup only when it is refused or fails. A successful purge is audited by the bot.
// A lookup that succeeds tells the person by direct message (not when the admin looks up their own memory); if that message cannot be sent, the admin is told.
// API: lookup(env, event, command), purge(env, event, command) -> Promise<void>, and the command types they take.
import { reasonOf, recordStaffAction } from "../../audit";
import type { SafeText } from "../../slack/egress";
import type { AuditAction } from "../../types";
import { MEMORY_REASON_MAX, type MemoryCommand, type MemoryEvent } from "./command";
import { sayTo, visibleFacts, type MemoryEnv } from "./env";
import {
  ADMIN_ONLY_LOOKUP, ADMIN_ONLY_PURGE, LOOKED_AT_NOTICE, LOOKUP_FAILED, NOTICE_FAILED, PURGE_FAILED, REASON_LONG, REASON_REQUIRED, UNCHECKED,
  USAGE_LOOKUP, USAGE_PURGE, lookupText, purgeText,
} from "./replies";

export type LookupCommand = Extract<MemoryCommand, { kind: "lookup" }>;
export type PurgeCommand = Extract<MemoryCommand, { kind: "purge" }>;

type Verb = "lookup" | "purge";
type Target = { target: string | null; reason: string };
type Refusal = { text: SafeText; code: string; target: string | null };

const VERBS: Record<Verb, { action: AuditAction; admin: SafeText; usage: SafeText }> = {
  lookup: { action: "memory_lookup", admin: ADMIN_ONLY_LOOKUP, usage: USAGE_LOOKUP },
  purge: { action: "memory_purged", admin: ADMIN_ONLY_PURGE, usage: USAGE_PURGE },
};

// The first failed check wins, and the reply names only what is missing. A person who is not an admin learns nothing about the usage.
function refusalOf(env: MemoryEnv, actor: string, cmd: Target, verb: Verb): Refusal | null {
  const target = cmd.target;
  if (!env.ctx.isAdmin(actor)) return { text: VERBS[verb].admin, code: "not_admin", target };
  if (target === null) return { text: VERBS[verb].usage, code: "no_target", target };
  if (cmd.reason === "") return { text: REASON_REQUIRED, code: "no_reason", target };
  if (Array.from(cmd.reason).length > MEMORY_REASON_MAX) return { text: REASON_LONG, code: "reason_too_long", target };
  return null;
}

type Entry = { target: string | null; result: "ok" | "denied" | "error"; reason: string };

async function audit(env: MemoryEnv, actor: string, verb: Verb, entry: Entry): Promise<void> {
  await recordStaffAction(env.ctx.site, env.ctx.log, {
    actorSlackId: actor,
    actorKind: "staff",
    action: VERBS[verb].action,
    ...(entry.target ? { targetSlackId: entry.target } : {}),
    result: entry.result,
    reason: entry.reason,
  });
}

async function refuse(env: MemoryEnv, e: MemoryEvent, verb: Verb, refusal: Refusal): Promise<void> {
  await audit(env, e.user ?? "", verb, { target: refusal.target, result: "denied", reason: refusal.code });
  await sayTo(env, e, refusal.text);
}

// The person's facts, checked as the person would see them, then the person is told. Their notice is sent only after the lookup succeeded.
export async function lookup(env: MemoryEnv, e: MemoryEvent, cmd: LookupCommand): Promise<void> {
  const actor = e.user ?? "";
  const refusal = refusalOf(env, actor, cmd, "lookup");
  if (refusal) return refuse(env, e, "lookup", refusal);
  const target = cmd.target ?? "";
  let view;
  try {
    view = await env.ctx.site.memory(target, actor, cmd.reason);
  } catch (err) {
    await audit(env, actor, "lookup", { target, result: "error", reason: reasonOf(err) });
    return sayTo(env, e, LOOKUP_FAILED);
  }
  const checked = await visibleFacts(env, target, view.facts);
  if (!checked) return sayTo(env, e, UNCHECKED);
  await sayTo(env, e, lookupText(target, checked.shown, checked.hidden));
  if (target === actor) return;
  const notice = await env.ctx.dm(target, LOOKED_AT_NOTICE);
  if (!notice.ok) {
    env.ctx.log.warn("memory.notice_failed", { code: notice.code });
    await sayTo(env, e, NOTICE_FAILED);
  }
}

// Removes every stored fact for the person, leaving their historical consent record intact.
export async function purge(env: MemoryEnv, e: MemoryEvent, cmd: PurgeCommand): Promise<void> {
  const actor = e.user ?? "";
  const refusal = refusalOf(env, actor, cmd, "purge");
  if (refusal) return refuse(env, e, "purge", refusal);
  const target = cmd.target ?? "";
  let removed: number;
  try {
    ({ removed } = await env.ctx.site.forgetMemory(target));
  } catch (err) {
    await audit(env, actor, "purge", { target, result: "error", reason: reasonOf(err) });
    return sayTo(env, e, PURGE_FAILED);
  }
  await audit(env, actor, "purge", { target, result: "ok", reason: cmd.reason });
  return sayTo(env, e, purgeText(target, removed));
}
