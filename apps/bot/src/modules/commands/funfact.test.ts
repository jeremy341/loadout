import { describe, expect, test } from "bun:test";
import { createFakeFilter, createFakeModelGate, createForbiddenModelGate } from "../../contracts/fakes";
import { filterReply } from "../safety/filter";
import { CHANNEL, MEMBER_ID, fakeCtx } from "../_testkit";
import { FUNFACT_OFF, FUNFACT_SYSTEM, FUNFACT_UNAVAILABLE, funFact, topicFor } from "./funfact";

const asker = { userId: MEMBER_ID, channelId: CHANNEL };

describe("/loadout-funfact", () => {
  test("asks the fun fact lane for one fact on a picked topic and returns the filtered text", async () => {
    const ai = createFakeModelGate({ reply: "Octopuses have three hearts." });
    const fact = await funFact(fakeCtx({ ai }), asker, createFakeFilter(), 0);
    expect(String(fact)).toBe("Octopuses have three hearts.");
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]).toMatchObject({ lane: "funfact", userId: MEMBER_ID, channelId: CHANNEL, system: FUNFACT_SYSTEM });
    expect(ai.calls[0]?.prompt).toContain(topicFor(0));
  });

  test("without a model, the model gate is never called", async () => {
    const ai = Object.assign(createForbiddenModelGate(), { enabled: () => false });
    expect(await funFact(fakeCtx({ ai }), asker, createFakeFilter())).toBe(FUNFACT_OFF);
  });

  test("a refused call, an empty answer or a filtered answer gives the fixed line", async () => {
    expect(await funFact(fakeCtx({ ai: createFakeModelGate({ deny: "user_limit" }) }), asker, createFakeFilter())).toBe(FUNFACT_UNAVAILABLE);
    expect(await funFact(fakeCtx({ ai: createFakeModelGate({ reply: "  " }) }), asker, createFakeFilter())).toBe(FUNFACT_UNAVAILABLE);
    expect(await funFact(fakeCtx({ ai: createFakeModelGate({ reply: "x" }) }), asker, createFakeFilter(() => "money"))).toBe(FUNFACT_UNAVAILABLE);
  });

  test("the real filter keeps a mention out of the reply", async () => {
    const ai = createFakeModelGate({ reply: "Ask <@U0000000009> about it, bees can count." });
    expect(await funFact(fakeCtx({ ai }), asker, filterReply)).not.toContain("<@U0000000009>");
  });

  test("every random number picks a topic", () => {
    for (const r of [0, 0.5, 0.999999, 1]) expect(topicFor(r).length).toBeGreaterThan(0);
  });
});
