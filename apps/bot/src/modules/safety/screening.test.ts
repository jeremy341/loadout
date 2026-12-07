import { describe, expect, test } from "bun:test";
import { createFakeSafeguard } from "../../contracts/fakes";
import { createSeen, screenContext } from "./screening";

describe("screening helpers", () => {
  const screen = (text: string) => (text.includes("badword") ? ({ hit: true, kind: "abuse" } as const) : ({ hit: false } as const));

  test("screenContext never screens the bot's own lines, and drops a hit with no author without reporting it", async () => {
    const safeguard = createFakeSafeguard();
    const kept = await screenContext(
      [{ ts: "1", user: "UBOT", text: "badword from me" }, { ts: "2", text: "badword anonymous" }, { ts: "3", user: "UA", text: "hello" }],
      { screen, safeguard, seen: createSeen(), channel: "C1", botUserId: "UBOT" },
    );
    expect(kept.map((m) => m.ts)).toEqual(["1", "3"]);
    expect(safeguard.events).toEqual([]);
  });

  test("createSeen forgets the oldest key past its bound", () => {
    const seen = createSeen(2);
    seen.add("a");
    seen.add("b");
    seen.add("c");
    expect([seen.has("a"), seen.has("b"), seen.has("c")]).toEqual([false, true, true]);
  });
});
