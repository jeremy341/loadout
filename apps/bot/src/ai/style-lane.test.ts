import { expect, test } from "bun:test";
import { createModelGate } from "./gate";
import { fakeLog } from "../modules/_testkit";

// The style lane is one scheduled run, not a person's request, so it has no per-person limit. Its lane-wide ceiling is two an hour.
test("the style lane allows two calls an hour across every channel, then refuses", async () => {
  const gate = createModelGate({
    caller: async () => ({ text: "- a point", tokens: 1, inputTokens: 1, outputTokens: 0, truncated: false }),
    config: { safeguardLeadSlackIds: ["U0000000LEAD"],  },
    now: () => 1,
    log: fakeLog(),
  });
  const request = (channelId: string) => ({ lane: "style" as const, userId: "U0000000BOT", channelId, system: "s", prompt: "p", maxTokens: 10 });
  expect(await gate.call(request("C0000000TRAIN"))).toMatchObject({ ok: true });
  expect(await gate.call(request("C0000000OTHER"))).toMatchObject({ ok: true });
  expect(await gate.call(request("C0000000TRAIN"))).toEqual({ ok: false, reason: "lane_limit" });
});

test("the style lane does not count against a person's hour", async () => {
  const gate = createModelGate({
    caller: async () => ({ text: "- a point", tokens: 1, inputTokens: 1, outputTokens: 0, truncated: false }),
    config: { safeguardLeadSlackIds: ["U0000000LEAD"], aiUserRequestsPerHour: 1 },
    now: () => 1,
    log: fakeLog(),
  });
  const request = { lane: "style" as const, userId: "U0000000BOT", channelId: "C0000000TRAIN", system: "s", prompt: "p", maxTokens: 10 };
  expect(await gate.call(request)).toMatchObject({ ok: true });
  expect(await gate.call({ ...request, lane: "recap" as const })).toMatchObject({ ok: true });
});
