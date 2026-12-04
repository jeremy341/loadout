import { BRAND } from "../config.js";

// The §2.1 command catalog, in one table, because three things have to agree: what Slack is
// configured to send, what `/hannes-help` advertises, and what the handlers actually
// register. `src/scripts/checkManifest.ts` greps the source for `app.command("/hannes-…")`
// and fails if this list and the handlers disagree in either direction, so a command cannot
// be advertised without being gated, or gated without being documented.

export type Access = "anyone" | "helper" | "admin" | "self";

export interface CommandSpec {
  /** Without the leading slash. */
  name: string;
  args: string;
  purpose: string;
  access: Access;
  group: "Docs and advice" | "Calculators" | "Ships and review" | "Help desk" | "Memory" | "Utility";
}

export const COMMANDS: CommandSpec[] = [
  // ─── Docs and advice ───
  { name: "ask", args: "[question]", purpose: "Answer a program question from the docs, with the section cited. Says so when the docs don't cover it.", access: "anyone", group: "Docs and advice" },
  { name: "docs", args: "refresh", purpose: "Force a docs index refresh and clear the answer cache.", access: "admin", group: "Docs and advice" },
  { name: "fit", args: "[idea]", purpose: "Project-fit and track advisor: checks an idea against the docs, suggests one track, flags Research Mode, links the guides.", access: "anyone", group: "Docs and advice" },
  { name: "research", args: "[question]", purpose: "Research Mode check: is this an investigation, and what must the submission contain?", access: "anyone", group: "Docs and advice" },
  { name: "sources", args: "—", purpose: "Show the docs index: documents, pages, last refresh and the fetch mode.", access: "anyone", group: "Docs and advice" },
  { name: "status", args: "—", purpose: "The pinned program-status answer: what is settled, what is not.", access: "anyone", group: "Docs and advice" },
  { name: "toolbelt", args: "—", purpose: "The toolbelt explainer, marked provisional where the docs are.", access: "anyone", group: "Docs and advice" },
  { name: "track", args: "[description]", purpose: "Track suggestion only — narrower than /hannes-fit.", access: "anyone", group: "Docs and advice" },

  // ─── Calculators ───
  { name: "level", args: "[hours]", purpose: "Which level a number of approved hours reaches, and what the docs do and do not publish.", access: "anyone", group: "Calculators" },
  { name: "ore", args: "[hours] [track]", purpose: "Ore from approved hours, with the published rate cited.", access: "anyone", group: "Calculators" },
  { name: "price", args: "[item] [level] …", purpose: "Final Ore price for a catalog item at a track level, with or without a Requisition.", access: "anyone", group: "Calculators" },
  { name: "prize", args: "[search]", purpose: "The working prize catalog with base prices and the hours each would take.", access: "anyone", group: "Calculators" },
  { name: "xp", args: "[hours] [track]", purpose: "Track XP from approved hours.", access: "anyone", group: "Calculators" },

  // ─── Ships and review ───
  { name: "accept", args: "[ship-id] [hours]", purpose: "Accept a ship: records approved hours and the Ore / XP illustration.", access: "helper", group: "Ships and review" },
  { name: "myships", args: "[status]", purpose: "List your own ships and their states.", access: "anyone", group: "Ships and review" },
  { name: "review", args: "[status]", purpose: "List ships awaiting review, with the reviewer checklist.", access: "helper", group: "Ships and review" },
  { name: "sendback", args: "[ship-id] [reason]", purpose: "Send a ship back with a written reason. The reason is required.", access: "helper", group: "Ships and review" },
  { name: "ship", args: "—", purpose: "Open the ship form: project, track, version, hours, journal, evidence.", access: "anyone", group: "Ships and review" },

  // ─── Help desk ───
  { name: "addhelper", args: "@user", purpose: "Add someone to the helpers list.", access: "admin", group: "Help desk" },
  { name: "helpers", args: "—", purpose: "List the current helpers.", access: "helper", group: "Help desk" },
  { name: "helpstats", args: "—", purpose: "Ticket totals: all, open, resolved.", access: "helper", group: "Help desk" },
  { name: "removehelper", args: "@user", purpose: "Remove someone from the helpers list.", access: "admin", group: "Help desk" },
  { name: "reopen", args: "—", purpose: "Reopen the ticket in this thread.", access: "helper", group: "Help desk" },
  { name: "resolve", args: "—", purpose: "Resolve the ticket in this thread.", access: "helper", group: "Help desk" },

  // ─── Memory ───
  { name: "forget", args: "[number]", purpose: "Remove a stored server fact by index.", access: "admin", group: "Memory" },
  { name: "memories", args: "—", purpose: "List the stored server facts.", access: "helper", group: "Memory" },
  { name: "mymemory", args: "[@user]", purpose: "Show what is remembered about you. Someone else's memory is admin-only and audited.", access: "self", group: "Memory" },
  { name: "remember", args: "[fact]", purpose: "Teach a server-wide fact, injected as an advisory note into every reply.", access: "admin", group: "Memory" },

  // ─── Utility ───
  { name: "coinflip", args: "—", purpose: "Flip a coin.", access: "anyone", group: "Utility" },
  { name: "countdown", args: "[time] [label]", purpose: "Countdown that posts to the channel at zero. Survives a restart.", access: "anyone", group: "Utility" },
  { name: "fact", args: "—", purpose: "A surprising fact about making things.", access: "anyone", group: "Utility" },
  { name: "help", args: "—", purpose: "Every command, grouped.", access: "anyone", group: "Utility" },
  { name: "joke", args: "—", purpose: "A joke. Clean, and about building.", access: "anyone", group: "Utility" },
  { name: "ping", args: "—", purpose: "Latency and index check.", access: "anyone", group: "Utility" },
  { name: "poll", args: "Question; Opt1, Opt2 [, 10min]", purpose: "Emoji-reaction poll, optionally auto-closing. Survives a restart.", access: "anyone", group: "Utility" },
  { name: "remind", args: "[time] [message]", purpose: "Reminder. Units s, min, h; up to 24h. Survives a restart.", access: "anyone", group: "Utility" },
  { name: "stats", args: "—", purpose: "Activity counters since the last restart.", access: "anyone", group: "Utility" },
];

export const COMMAND_GROUPS: CommandSpec["group"][] = ["Docs and advice", "Calculators", "Ships and review", "Help desk", "Memory", "Utility"];

export function commandNames(): string[] {
  return COMMANDS.map((c) => c.name).sort();
}

/** `/hannes-ask`, given the configured prefix. */
export function commandPath(name: string): string {
  return `${BRAND.commandPrefix}${name}`;
}

export function helpText(forUser: { helper: boolean; admin: boolean }): string {
  const lines: string[] = [`*${BRAND.name} — ${COMMANDS.length} commands*`, ""];
  for (const group of COMMAND_GROUPS) {
    const rows = COMMANDS.filter((c) => c.group === group);
    lines.push(`*${group}*`);
    for (const c of rows) {
      if (c.access === "admin" && !forUser.admin) continue;
      if (c.access === "helper" && !forUser.helper && !forUser.admin) continue;
      const gate = c.access === "anyone" || c.access === "self" ? "" : c.access === "admin" ? " _(admin)_" : " _(helper)_";
      lines.push(`• \`${commandPath(c.name)} ${c.args}\` — ${c.purpose}${gate}`);
    }
    lines.push("");
  }
  lines.push(`You can also say \`${BRAND.inlinePrefix}recap\`, \`${BRAND.inlinePrefix}journal <text>\` or \`${BRAND.inlinePrefix}hours <n>\` in a thread, and \`${BRAND.threadStop}\` / \`${BRAND.threadStart}\` to mute or unmute me in one thread.`);
  return lines.join("\n");
}
