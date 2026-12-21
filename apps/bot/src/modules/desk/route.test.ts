import { describe, expect, test } from "bun:test";
import { fakeCtx } from "../_testkit";
import type { DeskFlow } from "./flow";
import { createDeskRouter } from "./route";

// Slack gives a message with a file a file_share subtype, and a thread reply sent "also to channel" a thread_broadcast subtype.
// Both are a person's own words, so the desk takes them; edits, joins and bot messages stay ignored.
const HELP = "C0000000010";
const USER = "U0000000002";

function router() {
  const ctx = fakeCtx({ config: { helpChannelId: HELP } });
  const questions: unknown[] = [];
  const replies: unknown[] = [];
  const flow = {
    handleQuestion: async (m: unknown) => void questions.push(m),
    handleThreadMessage: async (m: unknown) => void replies.push(m),
  } as unknown as DeskFlow;
  return { route: createDeskRouter({ ctx, flow }), questions, replies };
}

const message = (fields: Record<string, unknown>) => ({ channel: HELP, ts: "1700000000.000200", user: USER, text: "My soldering iron will not heat up", ...fields });

describe("desk routing of message subtypes", () => {
  test("a question with a file attached becomes a question", async () => {
    const r = router();
    await r.route(message({ subtype: "file_share" }));
    expect(r.questions).toHaveLength(1);
  });

  test("a thread reply with a file, or sent also to the channel, reaches the ticket", async () => {
    const r = router();
    await r.route(message({ subtype: "file_share", thread_ts: "1700000000.000100" }));
    await r.route(message({ subtype: "thread_broadcast", thread_ts: "1700000000.000100", ts: "1700000000.000300" }));
    expect(r.replies).toHaveLength(2);
    expect(r.questions).toHaveLength(0);
  });

  test("edits, joins and bot messages are still ignored", async () => {
    const r = router();
    for (const subtype of ["message_changed", "channel_join", "bot_message", "message_deleted"]) {
      await r.route(message({ subtype }));
      await r.route(message({ subtype, thread_ts: "1700000000.000100" }));
    }
    expect(r.questions).toHaveLength(0);
    expect(r.replies).toHaveLength(0);
  });
});

describe("desk message text", () => {
  test("the text reaches the ticket as the person wrote it, and a reply's file is noted", async () => {
    const r = router();
    await r.route(message({ text: "My R&amp;D board &lt;3 needs <@U0000000009|ada>" }));
    await r.route(message({ subtype: "file_share", thread_ts: "1700000000.000100", text: "", files: [{ id: "F1" }] }));
    await r.route(message({ thread_ts: "1700000000.000100", ts: "1700000000.000300", text: "thanks" }));
    expect(r.questions).toEqual([{ channel: HELP, ts: "1700000000.000200", user: USER, text: "My R&D board <3 needs @ada" }]);
    expect(r.replies).toMatchObject([{ text: "", hasFile: true }, { text: "thanks", hasFile: false }]);
  });
});
