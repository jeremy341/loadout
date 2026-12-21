// Private commands for historical facts and deletion.
// The platform keeps at most this many characters per fact, so the bot checks it first.
export const MEMORY_TEXT_MAX = 300;
// The platform's reason limit, which the audit record also uses.
export const MEMORY_REASON_MAX = 200;
export const MEMORY_ID_MAX = 64;
export type MemoryCommand =
  | { kind: "show" }
  | { kind: "off" }
  | { kind: "on" }
  | { kind: "delete_all" }
  | { kind: "delete"; id: string | null }
  | { kind: "lookup"; target: string | null; reason: string }
  | { kind: "purge"; target: string | null; reason: string };

export type MemoryEvent = { channel: string; channel_type?: string; user?: string; text?: string; ts: string; subtype?: string; bot_id?: string };

const WORDS = /^memory(?:\s+([\s\S]+))?$/i;
const MENTION = /^<@([UW][A-Z0-9]{8,20})(?:\|[^>]*)?>$/;
const FIXED = new Map<string, MemoryCommand>([
  ["show", { kind: "show" }],
  ["off", { kind: "off" }],
  ["on", { kind: "on" }],
  ["delete all", { kind: "delete_all" }],
]);

// "delete <id>" takes exactly one word. A missing or spaced id is a usage line, not a guess.
function deleteCommand(args: string): MemoryCommand {
  const id = /^\S+$/.test(args) && args.length <= MEMORY_ID_MAX ? args : null;
  return { kind: "delete", id };
}

// "<kind> <@person> <reason>". The person must be a mention; the reason is whatever follows, in the person's own case.
function targetCommand(kind: "lookup" | "purge", args: string): MemoryCommand {
  const first = args.split(/\s+/)[0] ?? "";
  const mention = MENTION.exec(first);
  if (!mention) return { kind, target: null, reason: args };
  return { kind, target: mention[1] ?? null, reason: args.slice(first.length).trim() };
}

const WITH_ARGS: ReadonlyMap<string, (args: string) => MemoryCommand> = new Map([
  ["delete", deleteCommand],
  ["lookup", (args) => targetCommand("lookup", args)],
  ["purge", (args) => targetCommand("purge", args)],
]);

// The command in the message, or null when it is not a memory command.
export function parseMemoryCommand(text: string): MemoryCommand | null {
  const match = WORDS.exec(text.trim());
  if (!match) return null;
  const rest = (match[1] ?? "").trim();
  if (rest === "") return { kind: "show" };
  const fixed = FIXED.get(rest.replace(/\s+/g, " ").toLowerCase());
  if (fixed) return fixed;
  const first = rest.split(/\s+/)[0] ?? "";
  const handler = WITH_ARGS.get(first.toLowerCase());
  return handler ? handler(rest.slice(first.length).trim()) : null;
}
