// Read or delete a person’s historical facts in their direct messages.
import { reasonOf } from "../../audit";
import type { MemoryEvent } from "./command";
import { sayTo, visibleFacts, type MemoryEnv } from "./env";
import {
  DELETE_FAILED, DELETED_ONE, NO_SUCH_FACT, OFF_SAVED, OFF_UNSAVED, ON_SAVED, ON_UNSAVED, SHOW_FAILED, UNCHECKED,
  USAGE_DELETE, deletedAllText, listingText,
} from "./replies";

// The listing of the person's own facts. The identity check needs the person's name, so an unreadable name refuses the listing.
export async function showOwn(env: MemoryEnv, e: MemoryEvent): Promise<void> {
  const user = e.user ?? "";
  let view;
  try {
    view = await env.ctx.site.memory(user, user);
  } catch {
    return sayTo(env, e, SHOW_FAILED);
  }
  const checked = await visibleFacts(env, user, view.facts);
  if (!checked) return sayTo(env, e, UNCHECKED);
  return sayTo(env, e, listingText(checked.shown, checked.hidden));
}

// Turning memory off removes all facts in the same transaction.
// Lets the bot learn about the person again, after an earlier "memory off".
export async function turnOn(env: MemoryEnv, e: MemoryEvent): Promise<void> {
  try {
    await env.ctx.site.setMemoryConsent(e.user ?? "", true);
  } catch {
    env.ctx.log.warn("memory.optin_unsaved");
    return sayTo(env, e, ON_UNSAVED);
  }
  return sayTo(env, e, ON_SAVED);
}

export async function turnOff(env: MemoryEnv, e: MemoryEvent): Promise<void> {
  try {
    await env.ctx.site.setMemoryConsent(e.user ?? "", false);
  } catch {
    env.ctx.log.warn("memory.optout_unsaved");
    return sayTo(env, e, OFF_UNSAVED);
  }
  return sayTo(env, e, OFF_SAVED);
}

// One fact by id. The store answers how many it removed: none means no fact had that id. An id the store refuses as malformed cannot
// be a fact's id, so it gets the same answer as an unknown one.
export async function deleteOne(env: MemoryEnv, e: MemoryEvent, id: string | null): Promise<void> {
  if (id === null) return sayTo(env, e, USAGE_DELETE);
  try {
    const { removed } = await env.ctx.site.forgetMemory(e.user ?? "", id);
    return sayTo(env, e, removed > 0 ? DELETED_ONE : NO_SUCH_FACT);
  } catch (err) {
    return sayTo(env, e, reasonOf(err) === "invalid_request" ? NO_SUCH_FACT : DELETE_FAILED);
  }
}

export async function deleteAll(env: MemoryEnv, e: MemoryEvent): Promise<void> {
  try {
    const { removed } = await env.ctx.site.forgetMemory(e.user ?? "");
    return sayTo(env, e, deletedAllText(removed));
  } catch {
    return sayTo(env, e, DELETE_FAILED);
  }
}
