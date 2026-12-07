import type { SafeText } from "../../slack/egress";
import type { Ctx } from "../../types";
import { labelPeople } from "../recap/neutral";
import { shownFacts } from "./identity";

export type MemoryEnv = {
  ctx: Ctx;
  names(userId: string): Promise<string | null>;
};

// A private reply in the conversation the message came from (always a direct message for memory).
export async function sayTo(env: MemoryEnv, e: { channel: string }, text: SafeText): Promise<void> {
  await env.ctx.say({ channel: e.channel, text });
}

// The facts shown to a viewer, after the identity check against the person's current name. Null when the name cannot be read, so the
// caller refuses instead of showing facts it could not check.
export async function visibleFacts<T extends { text: string }>(env: MemoryEnv, user: string, facts: readonly T[]): Promise<{ shown: T[]; hidden: number } | null> {
  let name: string | null;
  try {
    name = await env.names(user);
  } catch {
    env.ctx.log.warn("memory.names_unavailable");
    return null;
  }
  return shownFacts(facts, labelPeople([{ id: user, name }]), env.ctx.config.siteBaseUrl);
}
