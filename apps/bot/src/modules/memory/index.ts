// Private access to what the bot remembers about a person, and the controls over it: show, delete, off (which deletes everything)
// and on, in a direct message. Learning itself happens in the chat module.
import { isOwnMessage } from "../../contracts/identity";
import { getSlackWeb } from "../../slack/app";
import type { BotModule } from "../../types";
import { isPersonEvent } from "../style/command";
import { lookup, purge, type LookupCommand, type PurgeCommand } from "./admin";
import { parseMemoryCommand, type MemoryCommand, type MemoryEvent } from "./command";
import type { MemoryEnv } from "./env";
import { sayTo } from "./env";
import { VIEW_OFF } from "./replies";
import { deleteAll, deleteOne, showOwn, turnOff, turnOn } from "./self";

// One handler per command word. The map is typed per command, so each handler gets exactly the fields its command carries.
type Handlers = { [K in MemoryCommand["kind"]]: (env: MemoryEnv, e: MemoryEvent, cmd: Extract<MemoryCommand, { kind: K }>) => Promise<void> };

const HANDLERS: Handlers = {
  show: (env, e) => showOwn(env, e),
  off: (env, e) => turnOff(env, e),
  on: (env, e) => turnOn(env, e),
  delete_all: (env, e) => deleteAll(env, e),
  delete: (env, e, cmd) => deleteOne(env, e, cmd.id),
  lookup: (env, e, cmd: LookupCommand) => lookup(env, e, cmd),
  purge: (env, e, cmd: PurgeCommand) => purge(env, e, cmd),
};

// The map is keyed by the command's own kind, so the handler for a kind always receives that kind's command.
function runCommand(env: MemoryEnv, e: MemoryEvent, cmd: MemoryCommand): Promise<void> {
  const viewing = cmd.kind === "show" || cmd.kind === "lookup";
  if (viewing && !env.ctx.config.memoryViewEnabled) return sayTo(env, e, VIEW_OFF);
  const handler = HANDLERS[cmd.kind] as (env: MemoryEnv, e: MemoryEvent, cmd: MemoryCommand) => Promise<void>;
  return handler(env, e, cmd);
}

async function onMessage(env: MemoryEnv, event: MemoryEvent): Promise<void> {
  if (isOwnMessage(event, { userId: env.ctx.botUserId, botId: env.ctx.botId })) return;
  if (event.channel_type !== "im") return;
  const cmd = isPersonEvent(event) ? parseMemoryCommand(event.text ?? "") : null;
  if (cmd) await runCommand(env, event, cmd);
}

export function createMemoryModule(): BotModule {
  return {
    name: "memory",
    register(app, ctx) {
      const web = getSlackWeb(app.client, ctx.log);
      const env: MemoryEnv = {
        ctx,
        names: async (userId) => {
          const found = await web.userInfo(userId);
          if (!found.ok) throw new Error("user_info_unavailable");
          return found.value.name || null;
        },
      };
      app.event("message", async ({ event }) => {
        await onMessage(env, event as unknown as MemoryEvent).catch(() => ctx.log.warn("memory.message_failed"));
      });
    },
  };
}

export default createMemoryModule();
