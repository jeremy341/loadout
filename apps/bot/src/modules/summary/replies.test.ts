import { describe, expect, test } from "bun:test";
import { SUMMARY_MAX_MESSAGES } from "./command";
import { composeSummary, deletedText, deleteFailedText, failureText, hintText, REPLY_DELETE_FAILED, REPLY_FORBIDDEN, todayNote } from "./replies";

describe("todayNote", () => {
  test("says how many messages a summary covers, and that a model made it", () => {
    const note = todayNote({ bullets: [], covered: 42, capped: false, partial: false });
    expect(note).toContain("Covers 42 messages.");
    expect(note).toContain("made by a model");
    expect(note).not.toContain(String(SUMMARY_MAX_MESSAGES));
  });

  test("names the cap when the day had more messages than it reads", () => {
    const note = todayNote({ bullets: [], covered: 5000, capped: true, partial: true });
    expect(note).toContain(`more than ${SUMMARY_MAX_MESSAGES} messages`);
    expect(note).toContain(`the latest ${SUMMARY_MAX_MESSAGES}`);
  });
});

describe("composeSummary", () => {
  test("escapes what the model or a message wrote, so it cannot ping, link or break the post", () => {
    const text = composeSummary("Summary", ["<!channel> see <https://evil.example|here>"], "note");
    expect(text).not.toContain("<!channel>");
    expect(text).not.toContain("<https://evil");
    expect(text).toContain("&lt;!channel&gt;");
    expect(text).toContain("evil[.]example");
  });

  test("lays out a title, one bullet per line and a closing note", () => {
    expect<string>(composeSummary("Summary of 2026-12-06", ["one", "two"], "note")).toBe("*Summary of 2026-12-06*\n• one\n• two\n_note_");
  });
});

describe("the replies", () => {
  test("deletes say what was removed, singular and plural, and a day with nothing to remove", () => {
    expect(deletedText(1, null)).toBe("Removed 1 stored summary for this channel.");
    expect(deletedText(2, null)).toBe("Removed 2 stored summaries for this channel.");
    expect(deletedText(0, "2026-12-06")).toBe("There was no stored summary for 2026-12-06.");
    expect(deletedText(1, "2026-12-06")).toBe("Removed the stored summary for 2026-12-06.");
  });

  test("a platform refusal is named, and anything else is the generic failure", () => {
    expect(deleteFailedText("forbidden")).toBe(REPLY_FORBIDDEN);
    expect(deleteFailedText("server_error")).toBe(REPLY_DELETE_FAILED);
  });

  test("a failed summary maps to the right private line", () => {
    expect(failureText("paused")).toContain("paused");
    expect(failureText("empty")).toContain("nothing to summarise");
    expect(failureText("read")).toContain("could not read");
    expect(failureText("model")).toContain("could not make");
  });

  test("the hint gives the two words for the bot's own name", () => {
    expect(hintText("Hannes")).toBe("Use Hannes:compact for today so far, or Hannes:yesterday for yesterday's summary.");
  });
});
