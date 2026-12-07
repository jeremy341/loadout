import { describe, expect, test } from "bun:test";
import { DELETE_ACTION } from "../avatar/command";
import { CHANNEL, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { createCatalog } from "./catalog";
import { createCommandsModule } from "./index";

type Sent = { text: string; response_type?: string };

// Registers the real commands module, so the avatar command goes through the module's own limiter, ack and error handling.
async function registered(config: Parameters<typeof fakeCtx>[0] = {}) {
  const catalog = createCatalog();
  const app = fakeApp();
  await createCommandsModule(catalog).register(app, fakeCtx(config));
  return { app, catalog };
}

async function runAvatar(app: ReturnType<typeof fakeApp>, user = MEMBER_ID): Promise<Sent[]> {
  const handler = app.commands.get("/loadout-pixelavatar");
  if (!handler) throw new Error("the avatar command is not registered");
  const sent: Sent[] = [];
  await handler({
    ack: async () => undefined,
    command: { text: "", user_id: user, channel_id: CHANNEL },
    respond: async (message: Sent) => {
      sent.push(message);
    },
  });
  return sent;
}

describe("/loadout-pixelavatar through the commands module", () => {
  test("the catalogue lists it, and /loadout-help shows it", async () => {
    const { catalog } = await registered();
    expect(catalog.list().map((c) => c.name)).toContain("/loadout-pixelavatar");
    expect(catalog.helpText()).toContain("/loadout-pixelavatar [size]");
  });

  test("with no channel listed it replies privately that it is off", async () => {
    const { app } = await registered();
    const sent = await runAvatar(app);
    expect(sent).toEqual([{ text: "The pixel avatar command is off.", response_type: "ephemeral" }]);
  });

  test("the delete button is registered, and a press with no user does nothing", async () => {
    const { app } = await registered();
    const action = app.actions.get(DELETE_ACTION);
    expect(action).toBeDefined();
    let acked = false;
    await action?.({ ack: async () => void (acked = true), body: {}, action: { value: "F0000000PIX1" } });
    expect(acked).toBe(true);
    expect(app.ephemerals).toHaveLength(0);
  });

  test("the module's per-person limit applies: the eleventh call in a minute gets the too-many reply", async () => {
    const { app } = await registered();
    let last: Sent[] = [];
    for (let i = 0; i < 11; i += 1) last = await runAvatar(app);
    expect(last[0]?.text).toBe("Too many commands in a minute. Wait a moment and try again.");
  });
});
