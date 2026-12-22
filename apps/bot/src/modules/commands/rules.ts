// Pure rules for the slash commands: the command list, argument parsing and the message texts.
// No Slack or site calls here, so every rule is tested alone. Every text that holds user, site or model words is built
// with the egress helpers, so it comes out escaped (SafeText).
// API: COMMANDS, ensureCommands(catalog, infos), validateShipText, shipMessage, latestShip, parseAsk, parseMentionId,
// helpersText, statsText, coinText, randomBit, helpStatsText.
import { escapeText, joinSafe, mention, mrkdwn, safeLink, userText, type SafeText } from "../../slack/egress";
import type { ShipView, Stats, TicketStats } from "../../types";
import type { CommandCatalog, CommandInfo } from "./catalog";

export const SHIP_TEXT_MAX = 200;
// Every /loadout-* command module limits each person to this many uses a minute (calc has its own, stricter window).
export const COMMANDS_PER_MINUTE = 10;
export const TOO_MANY_COMMANDS_TEXT = "Too many commands in a minute. Wait a moment and try again.";

// The existing commands, including the tools ones (reminders, countdowns, polls), so help is complete from one place.
// They are added to the shared catalog when the module registers; other modules add their own.
export const COMMANDS: readonly CommandInfo[] = [
  { name: "/loadout-help", usage: "/loadout-help", summary: "List the commands.", audience: "everyone" },
  { name: "/loadout-ping", usage: "/loadout-ping", summary: "Check the round trip to Slack and the site.", audience: "everyone" },
  { name: "/loadout-ship", usage: "/loadout-ship <text>", summary: "Announce your latest approved ship in this channel.", audience: "everyone" },
  { name: "/loadout-lastship", usage: "/loadout-lastship [@member]", summary: "The most recent approved ship, yours or a member's.", audience: "everyone" },
  { name: "/loadout-ask", usage: "/loadout-ask [public] <question>", summary: "Answer from the docs. Add public to post it.", audience: "everyone" },
  { name: "/loadout-remind", usage: "/loadout-remind <time> <text>", summary: "DM yourself a reminder, for example 10min.", audience: "everyone" },
  { name: "/loadout-countdown", usage: "/loadout-countdown <time> <label>", summary: "Post to this channel when the time is up.", audience: "everyone" },
  { name: "/loadout-poll", usage: "/loadout-poll Question; A, B, C [, 10min]", summary: "Start a poll with number reactions.", audience: "everyone" },
  { name: "/loadout-stats", usage: "/loadout-stats", summary: "Counts since the last restart.", audience: "everyone" },
  { name: "/loadout-coinflip", usage: "/loadout-coinflip", summary: "Flip a coin. Only you see the result.", audience: "everyone" },
  { name: "/loadout-funfact", usage: "/loadout-funfact", summary: "A random surprising fact. Only you see it.", audience: "everyone" },
  { name: "/loadout-pixelavatar", usage: "/loadout-pixelavatar [size]", summary: "Post a pixel-art copy of your own avatar, where it is switched on.", audience: "everyone" },
  { name: "/loadout-helpstats", usage: "/loadout-helpstats", summary: "Help desk ticket counts.", audience: "helper" },
  { name: "/loadout-fact", usage: "/loadout-fact add <text> | remove <id> | list", summary: "Community facts. Admins add or remove; helpers list.", audience: "helper" },
  { name: "/loadout-helpers", usage: "/loadout-helpers", summary: "List the helpers.", audience: "helper" },
  { name: "/loadout-addhelper", usage: "/loadout-addhelper @user", summary: "Add a helper.", audience: "admin" },
  { name: "/loadout-removehelper", usage: "/loadout-removehelper @user", summary: "Remove a helper.", audience: "admin" },
];

const sameInfo = (a: CommandInfo, b: CommandInfo): boolean =>
  a.usage === b.usage && a.summary === b.summary && a.audience === b.audience;

// Adds each command to the catalog. An entry that is already there unchanged is skipped, so registering twice is safe;
// a different command under the same name throws, so two modules cannot quietly share one name.
export function ensureCommands(catalog: CommandCatalog, infos: readonly CommandInfo[]): void {
  for (const info of infos) {
    const existing = catalog.list().find((c) => c.name === info.name);
    if (!existing) catalog.add(info);
    else if (!sameInfo(existing, info)) throw new Error(`command ${info.name} is already in the catalog with different details`);
  }
}

export function validateShipText(raw: string): { ok: true; text: string } | { ok: false; error: string } {
  const text = raw.trim();
  if (text.length === 0) return { ok: false, error: "Add a few words about your ship, like /loadout-ship my first synth is working." };
  if (text.length > SHIP_TEXT_MAX) return { ok: false, error: `Keep the ship text to ${SHIP_TEXT_MAX} characters or fewer.` };
  return { ok: true, text };
}

// The most recent approved ship, judged by approvedAt, so the result does not depend on the site's ordering.
export function latestShip(ships: readonly ShipView[]): ShipView | null {
  let best: ShipView | null = null;
  for (const s of ships) {
    if (!best || Date.parse(s.approvedAt) > Date.parse(best.approvedAt)) best = s;
  }
  return best;
}

// The builder's words are escaped and their domains defanged; the ship address is shown only when it is a plain https link.
export function shipMessage(userId: string, ship: ShipView, text: string): SafeText {
  const title = userText(ship.title, { oneLine: true });
  const words = userText(text, { oneLine: true, defangDomains: true });
  return joinSafe([mrkdwn`${mention(userId)} shipped ${title}: ${words}`, safeLink(ship.url)], " ");
}

export function parseAsk(raw: string): { isPublic: boolean; question: string } | null {
  const text = raw.trim();
  const m = /^(public)(?:\s+|$)/i.exec(text);
  const isPublic = m !== null;
  const question = m ? text.slice(m[0].length).trim() : text;
  if (question.length === 0) return null;
  return { isPublic, question };
}

// One person, as Slack sends them: <@U123ABC>, <@U123ABC|name>, or a bare member id (a plain @name arrives when Slack's
// "Escape channels, users, and links" setting is off, and then the id has to be typed). Anything else gives null.
const MENTION_OR_ID = /^(?:<@([A-Z0-9]+)(?:\|[^<>@]*)?>|([A-Z0-9]+))$/;
const MEMBER_ID_RE = /^[UW][A-Z0-9]{8,20}$/;
export function parseMentionId(raw: string): string | null {
  const m = MENTION_OR_ID.exec(raw.trim());
  const id = m?.[1] ?? m?.[2];
  return id !== undefined && MEMBER_ID_RE.test(id) ? id : null;
}

export function helpersText(ids: readonly string[]): SafeText {
  if (ids.length === 0) return escapeText("No helpers yet.");
  return mrkdwn`Helpers: ${joinSafe(ids.map(mention), ", ")}`;
}

// The coin flip: the side comes from one crypto random bit, so heads and tails are equally likely.
export function coinText(bit: number): SafeText {
  return escapeText(bit === 1 ? "Tails." : "Heads.");
}

export function randomBit(): number {
  return (globalThis.crypto.getRandomValues(new Uint8Array(1))[0] ?? 0) & 1;
}

// The desk's three totals and the time the site read them. The site has already checked every field.
export function helpStatsText(stats: TicketStats): SafeText {
  return escapeText(
    [
      `Tickets in total: ${stats.total}`,
      `Open: ${stats.open}`,
      `Resolved: ${stats.resolved}`,
      `Counts read at ${new Date(stats.asOf).toISOString()}.`,
    ].join("\n"),
  );
}

export function statsText(stats: Stats): SafeText {
  return escapeText(
    [
      "Since the last restart:",
      `Tickets opened: ${stats.ticketsOpened}`,
      `Answered from docs: ${stats.answeredFromDocs}`,
      `Auto-closed: ${stats.autoClosed}`,
      `Reminders sent: ${stats.remindersSent}`,
      `Commands run: ${stats.commandsRun}`,
    ].join("\n"),
  );
}
