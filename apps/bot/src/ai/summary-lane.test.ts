import { expect, test } from "bun:test";
import { createModelGate } from "./gate";
import { fakeLog } from "../modules/_testkit";

// The summary lane is not a person's request, so no person's hour is used. Its lane-wide ceiling is 60 an hour across every channel.
test("the summary lane allows 60 calls an hour across every channel, then refuses", async () => {
  const gate = createModelGate({
    caller: async () => ({ text: "- a point", tokens: 1, inputTokens: 1, outputTokens: 0, truncated: false }),
    config: { safeguardLeadSlackIds: ["U0000000LEAD"],  },
    now: () => 1,
    log: fakeLog(),
  });
  const request = (channelId: string) => ({ lane: "summary" as const, userId: "U0000000BOT", channelId, system: "s", prompt: "p", maxTokens: 10 });
  for (let i = 0; i < 60; i += 1) {
    expect(await gate.call(request(`C000000${i % 3}`))).toMatchObject({ ok: true });
  }
  expect(await gate.call(request("C0000000OTHER"))).toEqual({ ok: false, reason: "lane_limit" });
});

test("the summary lane does not count against a person's hour", async () => {
  const gate = createModelGate({
    caller: async () => ({ text: "- a point", tokens: 1, inputTokens: 1, outputTokens: 0, truncated: false }),
    config: { safeguardLeadSlackIds: ["U0000000LEAD"], aiUserRequestsPerHour: 1 },
    now: () => 1,
    log: fakeLog(),
  });
  const request = { lane: "summary" as const, userId: "U0000000BOT", channelId: "C0000000SUMM0", system: "s", prompt: "p", maxTokens: 10 };
  expect(await gate.call(request)).toMatchObject({ ok: true });
  expect(await gate.call(request)).toMatchObject({ ok: true });
});
