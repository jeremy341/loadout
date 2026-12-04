// The single entry point for slash-command registration (SPEC §2.1).
//
// Two styles meet here, and the reason is the port rather than a decision: `docsCommands` and
// `utilityCommands` came across in Pixl's shape, where a module registers its handlers when it is
// imported. The five newer modules export a function. Both work — this file is the only place that
// has to know — and `src/scripts/checkManifest.ts` greps the whole `src/` tree for
// `app.command(...)`, so a command registered in either style is still counted against
// `COMMANDS` in registry.ts.
//
// Nothing is passed in: every module registers against the one `app` instance from
// `src/slack/app.js`, which is what the whole bot shares. Import order does not matter — no two
// modules register the same name, and Bolt keys handlers by command string.

import "./docsCommands.js";
import "./utilityCommands.js";
import { registerAdvisorCommands } from "./advisorCommands.js";
import { registerCalcCommands } from "./calcCommands.js";
import { registerHelpdeskCommands } from "./helpdeskCommands.js";
import { registerMemoryCommands } from "./memoryCommands.js";
import { registerShipCommands } from "./shipCommands.js";
import { COMMANDS, commandNames } from "./registry.js";

export function registerCommands(): void {
  registerAdvisorCommands();
  registerCalcCommands();
  registerHelpdeskCommands();
  registerMemoryCommands();
  registerShipCommands();
  // Belt and braces for the manifest check: a command that is in the catalog but whose module was
  // never imported would otherwise register nothing and say nothing.
  if (commandNames().length !== COMMANDS.length) {
    console.error(`[commands] catalog/handler mismatch: ${COMMANDS.length} advertised, ${commandNames().length} resolvable`);
  }
}

export { COMMANDS, COMMAND_GROUPS, commandNames, commandPath, helpText, type Access, type CommandSpec } from "./registry.js";
