import { expect, test } from "bun:test";
import { createModelGate } from "./gate";
import { fakeLog } from "../modules/_testkit";

// The recap lane is limited per channel across people, and each person's calls also count in the shared per-person window.
test("the recap lane allows twelve calls a channel an hour, then refuses", async () => {
  const gate = createModelGate({
    caller: async () => ({ text: "- a point", tokens: 1, inputTokens: 1, outputTokens: 0, truncated: false }),
    config: { safeguardLeadSlackIds: ["U0000000LEAD"],  },
    now: () => 1,
    log: fakeLog(),
  });
  const request = (userId: string) => ({ lane: "recap" as const, userId, channelId: "C0000000RECAP", system: "s", prompt: "p", maxTokens: 10 });
  for (let i = 0; i < 12; i += 1) expect(await gate.call(request(`U000000${String(i).padStart(4, "0")}`))).toMatchObject({ ok: true });
  expect(await gate.call(request("U0000009999"))).toEqual({ ok: false, reason: "channel_limit" });
});
