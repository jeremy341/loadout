import { describe, expect, test } from "bun:test";
import { SUMMARY_MAX_MESSAGES } from "./command";
import { readWindow, type HistoryClient, type HistoryPage, type RawMessage } from "./reader";

const source = { channel: "C_SUM", oldestMs: Date.parse("2026-12-06T23:00:00.000Z"), latestMs: Date.parse("2026-12-07T22:59:59.999Z"), botName: "Hannes" };

// A history that answers in pages, newest first, the way Slack does. Each page's cursor names the next page; the last has none.
function pagedClient(pages: RawMessage[][], options: { failOnPage?: number } = {}): HistoryClient & { calls: { cursor?: string; limit: number }[] } {
  const calls: { cursor?: string; limit: number }[] = [];
  return {
    calls,
    conversations: {
      async history(args) {
        calls.push({ cursor: args.cursor, limit: args.limit });
        const index = args.cursor ? Number(args.cursor.slice(1)) : 0;
        if (options.failOnPage === index) throw new Error("slack down");
        const next = index + 1 < pages.length ? `p${index + 1}` : "";
        const page: HistoryPage = { messages: pages[index] ?? [], response_metadata: { next_cursor: next } };
        return page;
      },
    },
  };
}

const person = (ts: string, user = "U_MEMBER", text = "hello"): RawMessage => ({ ts, user, text });

describe("readWindow", () => {
  test("reads every page, and returns people's messages oldest first", async () => {
    const client = pagedClient([
      [person("1700000300.000001", "U_B", "third"), { ts: "1700000250.000001", bot_id: "B1", text: "bot says hi" }],
      [person("1700000200.000001", "U_A", "second"), person("1700000100.000001", "U_A", "first")],
    ]);
    const read = await readWindow(client, { ...source, botName: "Hannes" });
    expect(read?.capped).toBe(false);
    expect(read?.messages.map((m) => m.text)).toEqual(["first", "second", "third"]);
    expect(client.calls.map((c) => c.cursor)).toEqual([undefined, "p1"]);
  });

  test("drops joins, edits, empty text, the request itself and other summary words", async () => {
    const client = pagedClient([
      [
        { ts: "1700000900.000001", user: "U_A", text: "Hannes:compact", subtype: undefined },
        { ts: "1700000800.000001", user: "U_A", text: "Hannes:yesterday" },
        { ts: "1700000700.000001", user: "U_A", text: "   " },
        { ts: "1700000600.000001", user: "U_A", text: "left", subtype: "channel_join" },
        { ts: "1700000500.000001", user: "U_A", text: "the request" },
        person("1700000400.000001", "U_A", "kept"),
      ],
    ]);
    const read = await readWindow(client, { ...source, skipTs: "1700000500.000001" });
    expect(read?.messages.map((m) => m.text)).toEqual(["kept"]);
  });

  test("asks for a page at a time, inclusive of both ends of the window", async () => {
    const client = pagedClient([[person("1700000100.000001")]]);
    await readWindow(client, source);
    expect(client.calls[0]?.limit).toBe(200);
  });

  test("a failed page makes the whole read fail, so no part of the day is used alone", async () => {
    const client = pagedClient([[person("1700000200.000001")], [person("1700000100.000001")]], { failOnPage: 1 });
    expect(await readWindow(client, source)).toBeNull();
  });

  test("stops at the cap and says so, keeping the newest messages", async () => {
    const pages: RawMessage[][] = [];
    for (let p = 0; p < 26; p += 1) {
      pages.push(Array.from({ length: 200 }, (_, i) => person(`${1700000000 + p * 200 + i}.000001`, "U_A", `m${p}-${i}`)));
    }
    const read = await readWindow(pagedClient(pages), source);
    expect(read?.capped).toBe(true);
    expect(read?.messages).toHaveLength(SUMMARY_MAX_MESSAGES);
  });

  test("a day of exactly the cap, with no further page, is not reported as capped", async () => {
    const pages: RawMessage[][] = [];
    for (let p = 0; p < 25; p += 1) {
      pages.push(Array.from({ length: 200 }, (_, i) => person(`${1700000000 + p * 200 + i}.000001`)));
    }
    const read = await readWindow(pagedClient(pages), source);
    expect(read?.capped).toBe(false);
    expect(read?.messages).toHaveLength(SUMMARY_MAX_MESSAGES);
  });

  test("a cursor that never ends stops with a failed read, rather than looping", async () => {
    const endless: HistoryClient = {
      conversations: {
        async history() {
          return { messages: [], response_metadata: { next_cursor: "again" } };
        },
      },
    };
    expect(await readWindow(endless, source)).toBeNull();
  });
});
