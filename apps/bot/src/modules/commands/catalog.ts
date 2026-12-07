// The slash command catalog: one registry the modules add their commands to, so /loadout-help lists every command from one place.
// API: createCatalog() -> { add(info), list(), helpText(), size() }, and the shared instance commandCatalog.
// add throws on a duplicate name and past MAX_COMMANDS (Slack's import screen has refused apps with more than 25 commands).
// Call add while registering, and read list or helpText when the command runs, so help always reflects what was registered.
export const MAX_COMMANDS = 25;

export type CommandAudience = "everyone" | "helper" | "admin";
export type CommandInfo = { name: string; usage: string; summary: string; audience: CommandAudience };

export type CommandCatalog = {
  add(info: CommandInfo): void;
  list(): readonly CommandInfo[];
  helpText(): string;
  size(): number;
};

const AUDIENCE_TAG: Record<CommandAudience, string> = { everyone: "", helper: " (helpers)", admin: " (admins)" };

export function createCatalog(): CommandCatalog {
  const commands: CommandInfo[] = [];
  return {
    add(info) {
      if (commands.some((c) => c.name === info.name)) throw new Error(`command ${info.name} is already in the catalog`);
      if (commands.length >= MAX_COMMANDS) throw new Error(`the catalog is full (${MAX_COMMANDS} commands)`);
      commands.push(info);
    },
    list: () => [...commands],
    helpText: () => commands.map((c) => `${c.usage}${AUDIENCE_TAG[c.audience]}: ${c.summary}`).join("\n"),
    size: () => commands.length,
  };
}

// The instance every module shares. Tests that register commands should build their own with createCatalog().
export const commandCatalog: CommandCatalog = createCatalog();
