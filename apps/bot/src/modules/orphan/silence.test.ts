import { describe, expect, test } from "bun:test";
import { shouldThank, type ThankConfig } from "./rule";

const ORPHAN = "B0000000ORP1";
const SILENCED = "C0000000SIL1";
const OPEN = "C0000000OPN1";
const config: ThankConfig = { orphanBotId: ORPHAN, helpChannelId: "", silencedChannelIds: [SILENCED] };

const orphanPost = (channel: string) => ({ channel, ts: "1700.1", bot_id: ORPHAN, subtype: "bot_message" });

describe("the thank-you in a silenced channel", () => {
  test("is never given in a silenced channel, and is given in an open one", () => {
    expect(shouldThank(orphanPost(SILENCED), { config, lastThanked: new Map(), now: 0 })).toBe(false);
    expect(shouldThank(orphanPost(OPEN), { config, lastThanked: new Map(), now: 0 })).toBe(true);
  });
});
