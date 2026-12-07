// Pure rules for the /loadout-fact command: the subcommand, the screen a fact passes before the site gets it, and the list text.
// No Slack, site or model calls here. The handler (facts.ts) runs the safeguarding screen, which is async, and then these rules.
// API: FACT_TEXT_MAX, FACT_USAGE, factVerb(raw) -> "add" | "remove" | "list" | null,
//      parseFactCommand(raw) -> FactCommand | null, plainFactText(raw) -> the text as a person reads it, factScreenProblem(text, siteBaseUrl) -> the private reason, or null when the
//      text may be sent, factListText(facts) -> SafeText.
// The screen is deliberately simple and says what it cannot catch (see factScreenProblem). Every pattern here is one line, and
// the rest is the existing scrub (email, phone, Slack ids) and URL rules in modules/safety.
import { escapeText, joinSafe, mrkdwn, userText, type SafeText } from "../../slack/egress";
import type { ServerFact } from "../../types";
import { scrubPersonalData } from "../safety/scrub";
import { isAllowedUrl } from "../safety/urls";

export const FACT_TEXT_MAX = 300;
const ID_MAX = 64;

export type FactVerb = "add" | "remove" | "list";
export type FactCommand = { verb: "add"; text: string } | { verb: "remove"; id: string } | { verb: "list" };

export const FACT_USAGE = "Use: /loadout-fact add <text>, /loadout-fact remove <id>, or /loadout-fact list.";

const VERB = /^(add|remove|list)(?:\s+([\s\S]*))?$/i;

// The subcommand word in lower case, or null when the first word is none of the three. Used before the arguments are checked, so a
// person without the right role is refused whatever else they typed.
export function factVerb(raw: string): FactVerb | null {
  const verb = VERB.exec(raw.trim())?.[1]?.toLowerCase();
  return verb === "add" || verb === "remove" || verb === "list" ? verb : null;
}

// The whole command. add needs text, remove needs exactly one id (no spaces), and list takes nothing.
export function parseFactCommand(raw: string): FactCommand | null {
  const match = VERB.exec(raw.trim());
  if (!match) return null;
  const verb = match[1]!.toLowerCase();
  const rest = (match[2] ?? "").trim();
  if (verb === "remove") return parseRemoval(rest);
  if (verb === "add") return rest ? { verb, text: rest } : null;
  if (verb === "list") return rest === "" ? { verb } : null;
  return null;
}

function parseRemoval(id: string): FactCommand | null {
  return /^\S+$/.test(id) && id.length <= ID_MAX ? { verb: "remove", id } : null;
}

// A slash command arrives with a channel written as <#C123|name> and with &, < and > escaped. The fact is stored as a person reads
// it, so a sentence about a channel keeps the channel's name and is not taken for a Slack id.
const CHANNEL_REF = /<#[CG][A-Z0-9]+\|([^>|]+)>/g;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">" };

export function plainFactText(raw: string): string {
  return raw.replace(CHANNEL_REF, "#$1").replace(/&(?:amp|lt|gt);/g, (entity) => ENTITIES[entity] ?? entity);
}

const LENGTH_REASON = `Keep a fact to ${FACT_TEXT_MAX} characters or fewer.`;
const EMPTY_REASON = "Add the fact text after add, like /loadout-fact add <text>.";
const CONTACT_REASON = "It looks like a contact detail, a long number, a Slack id or a mention, so I did not add it. Facts are about the community, not people.";
const ADDRESS_REASON = "It looks like a street address, so I did not add it.";
const LINK_REASON = "It has a link that is not a plain page on this site, so I did not add it.";

// Patterns the existing rules do not cover. A plain @name, a Slack special mention such as <!channel>, and a street address: a house
// number with a street word (12 Main Street), or a street-name compound with a number (Hauptstrasse 5).
const HANDLE = /@\w/;
const SPECIAL_MENTION = /<!\w/;
const ADDRESS =
  /\b\d{1,5}[a-z]?,? (?:[A-Z][\w'.-]*\s){1,2}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Drive|Close|Court|Place|Way|Platz|Strasse|Straße|Weg|Gasse|Allee)\b|\b[A-Z][\w'-]*(?:strasse|straße|gasse|allee|weg)\s?\d{1,5}[a-z]?\b/;

// Returns the private reason a fact is refused, or null when it may be sent to the site. The safeguarding screen is not here: the
// handler runs it first, and a hit goes to the safeguarding route instead.
//
// What this catches: an email, a phone-like run of digits (so an ISO date such as 2026-12-07 counts as a long number), a Slack id
// (bare or as a mention), a plain @name, a <!channel>-style token, a street address of the common forms, and any link that is not a
// plain page on the site (a /docs/ page too, since no doc paths are passed in).
// What it cannot catch: a claim about who a real person is (there is no name list, and matching names would reject ordinary text),
// a person named without an @ or a mention, an account number that is not a long run of digits, a postcode alone, or a street written
// in a form the pattern does not know. An admin is responsible for the text; the platform stores it verbatim.
export function factScreenProblem(text: string, siteBaseUrl: string): string | null {
  if (text.trim() === "") return EMPTY_REASON;
  if (Array.from(text).length > FACT_TEXT_MAX) return LENGTH_REASON;
  if (scrubPersonalData(text) !== text) return CONTACT_REASON;
  if (HANDLE.test(text) || SPECIAL_MENTION.test(text)) return CONTACT_REASON;
  if (ADDRESS.test(text)) return ADDRESS_REASON;
  if (!isAllowedUrl(text, { siteBaseUrl, knownDocPaths: new Set(), retrievedText: "" })) return LINK_REASON;
  return null;
}

// One line per fact: its id, then its text on one line. Both are user words, so both are escaped.
export function factListText(facts: readonly ServerFact[]): SafeText {
  if (facts.length === 0) return escapeText("No community facts yet.");
  return joinSafe(facts.map((f) => mrkdwn`${userText(f.id, { oneLine: true, max: ID_MAX })}: ${userText(f.text, { oneLine: true })}`));
}
