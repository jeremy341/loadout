// With the switches off, the restored commands say so privately, read no Docs and reach no model.
import { describe, expect, test } from "bun:test";
import { createFakeDocs, createFakeSafeguard } from "./contracts/fakes";
import { ADVISOR_OFF, createAdvisorModule } from "./modules/advisor";
import { createCommandsModule } from "./modules/commands/index";
import { createCatalog } from "./modules/commands/catalog";
import { createScreen } from "./modules/safety/safeguard";
import { CALC_OFF, createProgramModule } from "./modules/program";
import { CHANNEL, MEMBER_ID, fakeApp, fakeCtx } from "./modules/_testkit";
import type { BotModule } from "./types";

const noDocs = createFakeDocs({});
const unused = { current: async () => { throw new Error("facts must not be read"); } };

async function run(module: BotModule, name: string, text: string): Promise<{ sent: string; modelCalls: number }> {
  const app = fakeApp();
  let modelCalls = 0;
  const ctx = fakeCtx({ ai: { enabled: () => true, tokensUsedToday: () => 0, call: async () => { modelCalls += 1; return { ok: false, reason: "error" }; } } });
  await module.register(app, ctx);
  const sent: unknown[] = [];
  await app.commands.get(name)!({ ack: async () => undefined, command: { text, user_id: MEMBER_ID, channel_id: CHANNEL, command: name }, respond: async (message: unknown) => void sent.push(message) } as never);
  return { sent: JSON.stringify(sent), modelCalls };
}

describe("restored features switched off", () => {
  test("/loadout-calc says it is off", async () => {
    const module = createProgramModule({ docs: noDocs, facts: unused as never }, createCatalog());
    expect((await run(module, "/loadout-calc", "ore 10")).sent).toContain(CALC_OFF);
  });

  test("/loadout-advise says it is off and calls no model", async () => {
    const safeguard = createFakeSafeguard();
    const module = createAdvisorModule({ docs: noDocs, screen: createScreen(), safeguard, catalog: createCatalog() });
    const result = await run(module, "/loadout-advise", "a CLI that parses build logs");
    expect(result.sent).toContain(ADVISOR_OFF);
    expect(result.modelCalls).toBe(0);
  });

  test("/loadout-ask says it is off", async () => {
    const result = await run(createCommandsModule(createCatalog()), "/loadout-ask", "how does Ore work?");
    expect(result.sent).toContain("Docs answers are turned off.");
    expect(result.modelCalls).toBe(0);
  });
});
