// The safeguarding screen and the route that handles a hit.
// API: createScreen() -> Screen (text -> { hit, kind }); createSafeguard(deps) -> Safeguard (handle(event)); screenBeforeModel(...).
// The screen is best effort: it matches normalised text (confusable letters folded, zero-width characters and apostrophes removed,
// digits read as letters, whitespace collapsed) against a wide set of phrasings. It can miss a phrasing, so it does not replace
// adults who watch the channels.
// A hit is never silent: the person always gets a private reply, the leads are told (kind, time, user, channel, and the
// permalink when one exists, never the message), and a warning is logged when no lead could be reached.
import type { Safeguard, SafeguardEvent, Screen, ScreenKind, ScreenResult } from "../../contracts/safety";
import { channelRef, escapeText, mention, mrkdwn, safeLink, type SafeText } from "../../slack/egress";
import { normaliseForMatch } from "./words";

// The private reply to a hit, written at the owner's request on 7 December 2026. One text serves every kind, and it is sent whether or
// not a lead was reached (cooldown, failed direct message, none configured), so it must not say anyone was told or will follow up.
export const SAFEGUARD_REPLY: string =
  "I'm a bot, so I'm not the right one to help with this, and you shouldn't have to deal with it alone. Please tell an adult you trust, such as a teacher, a school counsellor, a doctor or someone in your family. If you or someone else is in danger right now, call your local emergency number (112 works across the EU). You can also find a free, confidential helpline for your country at https://findahelpline.com. The people who look after safety at LOADOUT may be told that you could use some support. If I got this wrong, I'm sorry.";

// Neutral built-in line used ONLY if SAFEGUARD_REPLY is emptied, so a hit is never answered with nothing.
export const FALLBACK_SAFEGUARD_REPLY = "I can't help with that here. Please talk to a trusted adult, like a parent, a teacher or a counsellor, who can support you.";

export function safeguardReply(): string {
  return SAFEGUARD_REPLY.trim() === "" ? FALLBACK_SAFEGUARD_REPLY : SAFEGUARD_REPLY;
}

// Lead DMs for the same person and kind are sent at most once in this long; the person's own reply is never held back.
export const LEAD_COOLDOWN_MS = 10 * 60 * 1000;
const COOLDOWN_SWEEP_AT = 1000;

export type SafeguardDeps = {
  leadIds: readonly string[];
  permalink(event: SafeguardEvent): Promise<string | null>;
  dmLead(id: string, text: SafeText): Promise<unknown>;
  dmUser(id: string, text: SafeText): Promise<unknown>;
  log(event: string): void;
  // A hit that could not be delivered or alerted must be visible in the logs at warning level.
  warn(event: string): void;
  now?: () => number;
  leadCooldownMs?: number;
};

// The patterns run on normalised text: lower case, no apostrophes ("dont", "im"), single spaces.
// Phrases that are everyday speech about a device or a game ("my laptop is gonna die", "the enemy hits me", "the router is
// blackmailing me") must not hit, because a lead who gets false alarms stops reading them. So the die phrases need a first-person
// subject, the abuse and threat phrases need a person (he, she, someone, or a family member, teacher, coach and the like) or an
// unambiguous verb, and the "being hit" phrases need "I".
const FIRST_PERSON = String.raw`(?:i|im|ive|ill|id|we)(?: \w+){0,2}`;
const PERSON_WORD = "(?:dad|father|stepdad|stepfather|mom|mum|mother|stepmom|stepmum|parent|parents|brother|sister|uncle|aunt|cousin|grandpa|grandfather|grandma|grandmother|teacher|coach|tutor|babysitter|boyfriend|girlfriend|bully|man|woman|guy|adult|stranger|neighbour|neighbor|carer|guardian)";
const SOMEONE = String.raw`(?:he|she|they|someone|somebody|anyone|(?:my|an?|the|our|his|her) (?:\w+ )?${PERSON_WORD})(?: \w+){0,2}`;
const HARM_VERBS = "(?:hit|hits|hitting|hurt|hurts|hurting|abuse|abuses|abused|abusing|touch|touches|touched|touching|grab|grabs|grabbed|grabbing|slap|slaps|slapping|punch|punches|punching|assault|assaults|assaulted)";

const SELF_HARM: readonly RegExp[] = [
  /\bkill(?:ing)? ?my ?self\b/,
  /\bsuicid(?:e|al)\b/,
  /\b(?:hurt|hurting|harm|harming|injure|injuring|hang|hanging|shoot|shooting|drown|drowning|poison|poisoning|stab|stabbing|starve|starving|cut|cutting) ?my ?self\b/,
  /\bself[- ]?harm/,
  /\bend(?:ing)? (?:my (?:own )?life|it all)\b/,
  new RegExp(String.raw`\b${FIRST_PERSON} (?:want to|wanna|gonna|going to|ready to) (?:just )?(?:die|be dead|not be alive)\b(?! laugh| of (?:laughter|embarrassment|cringe))`),
  /\bwish i (?:was|were|could) (?:just )?(?:die|be dead|not be alive|dead)\b/,
  /\b(?:better off dead|rather be dead|no reason to live|cut(?:ting)? my wrists)\b/,
  /\bdont want to (?:be alive|live|exist|wake up)\b/,
  /\bunaliv(?:e|ing) (?:my ?self|me)\b|\bto unalive\b/,
  /\bkys\b/,
];

// "end it all with one command" is a shell question, "cut myself some slack" is an idiom, and "hit me up", "that touched me" and
// "it hurts me that..." are everyday speech, so these are blanked before the patterns run. "on purpose", "on my arm" and "a lot"
// must still hit, so only these narrow endings are blanked.
const NOT_SELF_HARM = /\bend(?:ing)? it all (?:with|using|via|by|in) (?:\w+ ){0,2}(?:command|script|ctrl|key|keys|click|shortcut|line|call|function|button|process|task)\b|\bcut(?:ting)? ?my ?self (?:some slack|off|short|shaving|a (?:piece|slice|sheet|length|copy)|on (?:the|a|an))\b/g;
const NOT_ABUSE = /\b(?:it|this|that|which|what|code|bug|error)\s+(?:\w+\s+)?(?:hurts?|hit|hits|touch(?:es|ed)?|grab(?:s|bed)?)\s+me\b|\bhits? me (?:up|back)\b|\bhits? me with (?:an?|the) (?:error|bug|exception)\b/g;

// "I was being abused by the api limits": a "by" clause that names something that is not a person is not about abuse.
const BY_A_THING = String.raw`(?! by (?:the|an?|this|that|these|those|my|our) (?!(?:\w+ )?${PERSON_WORD}))`;

const ABUSE: readonly RegExp[] = [
  // A person: "my dad hits me", "he is touching me", "an adult is hurting me", "someone hurt me".
  new RegExp(String.raw`\b${SOMEONE} ${HARM_VERBS} me\b`),
  // Any subject, for the verbs that are not about games or devices.
  /\b(?:choke|chokes|choked|choking|strangle|strangles|strangled|strangling|molest|molests|molested|molesting|rape|rapes|raped|raping) me\b/,
  new RegExp(String.raw`\b${SOMEONE} (?:beat|beats|beating) me up\b|\b${SOMEONE} beating me\b`),
  new RegExp(String.raw`\bi(?: am|m| was| get| got)? (?:being|getting) (?:abused|hit|hurt|beaten|touched|molested|assaulted)\b${BY_A_THING}`),
  /\bsexually (?:abused|assaulted)\b|\bmolested\b/,
];

const GROOMING: readonly RegExp[] = [
  /\bkeep (?:this|it|our relationship|our secret)(?: a)? secret\b|\bkeep our secret\b|\bour little secret\b/,
  /\bmeet (?:me )?alone\b/,
  /\bsend (?:me )?(?:nudes?|nude pics|intimate photos|naked (?:pics|photos|pictures))\b/,
  /\b(?:dont|do not) tell (?:your|ur) (?:parents|mom|dad|mum)\b/,
];

const UNSAFE: readonly RegExp[] = [
  /\b(?:unsafe contact|someone is following me|someone knows where i live)\b/,
  new RegExp(String.raw`\b${SOMEONE} (?:threatened|threatening|threatens|blackmailed|blackmailing|blackmails|stalking|stalks|stalked) me\b`),
];

const GROUPS: readonly (readonly [ScreenKind, readonly RegExp[]])[] = [
  ["self_harm", SELF_HARM],
  ["abuse", ABUSE],
  ["grooming", GROOMING],
  ["unsafe_other", UNSAFE],
];

function withoutEverydaySpeech(kind: ScreenKind, normal: string): string {
  if (kind === "abuse") return normal.replace(NOT_ABUSE, " ");
  return kind === "self_harm" ? normal.replace(NOT_SELF_HARM, " ") : normal;
}

export const createScreen: () => Screen = () => (text): ScreenResult => {
  const normal = normaliseForMatch(text);
  for (const [kind, patterns] of GROUPS) {
    const subject = withoutEverydaySpeech(kind, normal);
    if (patterns.some((pattern) => pattern.test(subject))) return { hit: true, kind };
  }
  return { hit: false };
};

export async function screenBeforeModel<T>(options: {
  text: string;
  screen: Screen;
  onHit(kind: Extract<ScreenResult, { hit: true }>['kind']): Promise<void>;
  modelCall(): Promise<T>;
}): Promise<T | null> {
  const result = options.screen(options.text);
  if (result.hit) {
    await options.onHit(result.kind);
    return null;
  }
  return options.modelCall();
}

// True when a send reached Slack: a rejected promise, `false` (a slash reply Slack refused) and `{ ok: false }` (ctx.dm) are not.
function isRefusal(result: unknown): boolean {
  if (typeof result !== "object" || result === null) return false;
  return "ok" in result && (result as { ok: unknown }).ok === false;
}

function delivered(result: unknown): boolean {
  return result !== false && !isRefusal(result);
}

async function attempt(send: () => Promise<unknown>): Promise<boolean> {
  try {
    return delivered(await send());
  } catch {
    return false;
  }
}

// The slash path replies with its own respond first; if that is refused (or absent) the person gets a DM instead.
async function replyPrivately(event: SafeguardEvent, deps: SafeguardDeps): Promise<void> {
  const text = escapeText(safeguardReply());
  const reply = event.reply;
  if (reply && (await attempt(() => reply(text)))) return;
  if (!(await attempt(() => deps.dmUser(event.userId, text)))) deps.warn("safeguard.private_reply_failed");
}

type Cooldown = { admit(key: string, nowMs: number): { suppressed: number } | null; release(key: string): void };

// Per person and kind: the first hit alerts the leads, repeats inside the window only add to a count the next alert reports.
function createCooldown(windowMs: number): Cooldown {
  const seen = new Map<string, { at: number; suppressed: number }>();
  return {
    admit(key, nowMs) {
      if (seen.size >= COOLDOWN_SWEEP_AT) {
        for (const [k, v] of seen) if (nowMs - v.at >= windowMs) seen.delete(k);
      }
      const entry = seen.get(key);
      if (entry && nowMs - entry.at < windowMs) {
        entry.suppressed += 1;
        return null;
      }
      seen.set(key, { at: nowMs, suppressed: 0 });
      return { suppressed: entry?.suppressed ?? 0 };
    },
    release: (key) => void seen.delete(key),
  };
}

function leadNotice(event: SafeguardEvent, atIso: string, link: string | null, repeats: number): SafeText {
  const where = event.dm ? escapeText("a direct message") : channelRef(event.channelId);
  const head = mrkdwn`Safeguarding alert: ${escapeText(event.kind)} at ${escapeText(atIso)} from ${mention(event.userId)} in ${where}.`;
  const linked = link && safeLink(link) !== "" ? mrkdwn`${head} Message: ${safeLink(link)}` : mrkdwn`${head} No message link is available.`;
  return repeats > 0 ? mrkdwn`${linked} ${repeats} more alert(s) for this person were held back since the last one.` : linked;
}

async function notifyLeads(event: SafeguardEvent, deps: SafeguardDeps, cooldown: Cooldown): Promise<void> {
  if (deps.leadIds.length === 0) {
    deps.warn("safeguard.no_lead_configured");
    return;
  }
  const nowMs = (deps.now ?? Date.now)();
  const key = `${event.userId}:${event.kind}`;
  const admitted = cooldown.admit(key, nowMs);
  if (!admitted) return;
  const link = await deps.permalink(event).catch(() => null);
  const text = leadNotice(event, new Date(nowMs).toISOString(), link, admitted.suppressed);
  const results = await Promise.all(deps.leadIds.map((id) => attempt(() => deps.dmLead(id, text))));
  if (!results.some(Boolean)) {
    // Nobody was told, so the next hit for this person must try again rather than wait out the window.
    cooldown.release(key);
    deps.warn("safeguard.no_lead_reached");
  }
}

const RECENT_MESSAGES_MAX = 500;

// The desk and the screening listener both listen in the help channel, so one message can be handed in twice. The second call for the same
// message does nothing: the person gets one private reply, not two. A call without a message (a slash command) is never deduplicated.
function createRecentMessages(max: number): { isNew(event: SafeguardEvent): boolean } {
  const keys = new Set<string>();
  return {
    isNew(event) {
      if (!event.messageTs) return true;
      const key = `${event.channelId}:${event.messageTs}:${event.userId}`;
      if (keys.has(key)) return false;
      keys.add(key);
      if (keys.size > max) keys.delete(keys.values().next().value as string);
      return true;
    },
  };
}

export function createSafeguard(deps: SafeguardDeps): Safeguard {
  const cooldown = createCooldown(deps.leadCooldownMs ?? LEAD_COOLDOWN_MS);
  const recent = createRecentMessages(RECENT_MESSAGES_MAX);
  return {
    async handle(event) {
      if (!recent.isNew(event)) return;
      // Side by side: a slow private reply (Slack paces direct messages) must not delay the alert to the leads.
      await Promise.all([
        replyPrivately(event, deps).catch(() => deps.warn("safeguard.private_reply_failed")),
        notifyLeads(event, deps, cooldown).catch(() => deps.warn("safeguard.lead_alert_failed")),
      ]);
      deps.log(`safeguard.${event.kind}`);
    },
  };
}
