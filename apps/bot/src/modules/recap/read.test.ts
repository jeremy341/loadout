import { describe, expect, test } from "bun:test";
import { readRecapMessages, type HistoryClient, type RawMessage } from "./read";
import type { RecapRequest } from "./command";

const request: RecapRequest = { channel: "C_RECAP", user: "U0000000AA", ts: "1700.000900", window: { kind: "minutes", minutes: 60 } };
const message = (ts: number, extra: Partial<RawMessage> = {}): RawMessage => ({ ts: `1700.${String(ts).padStart(6, "0")}`, user: "U0000000BB", text: `message ${ts}`, ...extra });

function clientWith(history: RawMessage[], replies: RawMessage[] = [], fail = false): HistoryClient & { calls: { method: string; args: Record<string, unknown> }[] } {
  const calls: { method: string; args: Record<string, unknown> }[] = [];
  return {
    calls,
    conversations: {
      async history(args) {
        calls.push({ method: "history", args });
        if (fail) throw new Error("not_in_channel");
        return { messages: history };
      },
      async replies(args) {
        calls.push({ method: "replies", args });
        return { messages: replies };
      },
    },
  };
}

describe("reading the channel window", () => {
  test("returns people's messages oldest first and leaves out bots, edits, empty text, the trigger and other recap requests", async () => {
    const history: RawMessage[] = [
      message(5),
      message(4, { bot_id: "B0000000001" }),
      message(3, { subtype: "channel_join" }),
      message(2, { text: "" }),
      message(900, { text: "Hannes:recap 2h", user: "U0000000AA" }),
      message(1, { text: "Hannes:recap" }),
      message(0),
    ];
    const read = await readRecapMessages(clientWith(history), { request, oldestMs: 0, botName: "Hannes" });
    expect(read).toEqual({ messages: [message(0), message(5)], more: false });
  });

  test("more than one hundred people's messages keeps the most recent hundred and says there were more", async () => {
    const history = Array.from({ length: 101 }, (_, i) => message(100 - i));
    const read = await readRecapMessages(clientWith(history), { request, oldestMs: 0, botName: "Hannes" });
    expect(read?.more).toBe(true);
    expect(read?.messages).toHaveLength(100);
    expect(read?.messages[0]?.ts).toBe("1700.000001");
    expect(read?.messages[99]?.ts).toBe("1700.000100");
  });

  test("a thread is read with replies, starting at the thread root", async () => {
    const client = clientWith([], [message(1)]);
    const threaded: RecapRequest = { ...request, threadTs: "1700.1" };
    const read = await readRecapMessages(client, { request: threaded, oldestMs: 1000, botName: "Hannes" });
    expect(read?.messages).toEqual([message(1)]);
    expect(client.calls[0]).toMatchObject({ method: "replies", args: { channel: "C_RECAP", ts: "1700.1" } });
  });

  test("asks only for the window's messages, from the window start in seconds", async () => {
    const client = clientWith([]);
    await readRecapMessages(client, { request, oldestMs: 1_700_000_000_000, botName: "Hannes" });
    expect(client.calls[0]?.args).toMatchObject({ channel: "C_RECAP", oldest: "1700000000.000000", latest: request.ts });
  });

  test("a failed read gives null, never a partial list", async () => {
    expect(await readRecapMessages(clientWith([], [], true), { request, oldestMs: 0, botName: "Hannes" })).toBeNull();
  });
});
