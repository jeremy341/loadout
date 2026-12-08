import { describe, expect, test } from "bun:test";
import { channelPostKind, mergePost, postSafeText, pushPost, verdictPost } from "./channel-posts";

describe("channelPostKind", () => {
  test("names the topic after the channel-post prefix", () => {
    expect(channelPostKind("review-verdict")).toBe("channel-post:review-verdict");
    expect(channelPostKind("code-host")).toBe("channel-post:code-host");
  });
});

describe("postSafeText", () => {
  test("removes hidden and bidi control characters", () => {
    expect(postSafeText("a\u0000b\u202ec\u0007d", 50)).toBe("abcd");
  });

  test("removes zero-width characters and direction marks, and keeps the emoji joiner", () => {
    expect(postSafeText("a​b‌c‎d‏e⁠f﻿g", 50)).toBe("abcdefg");
    expect(postSafeText("\u{1f468}‍\u{1f4bb}", 50)).toBe("\u{1f468}‍\u{1f4bb}");
  });

  test("turns angle brackets into lookalikes so no link or mention syntax survives", () => {
    const out = postSafeText("<!channel> <https://evil.example|click> <@U12345678>", 200);
    expect(out).not.toContain("<");
    expect(out).not.toContain(">");
    expect(out).toContain("‹!channel›");
  });

  test("does not entity-escape: the bot escapes once, on the way out", () => {
    expect(postSafeText("fish & chips", 50)).toBe("fish & chips");
  });

  test("collapses whitespace to one line and cuts by characters, not code units", () => {
    expect(postSafeText("one\n\ntwo\tthree", 50)).toBe("one two three");
    expect(postSafeText("abcdef", 4)).toBe("abc…");
    expect(Array.from(postSafeText("😀😀😀😀", 3))).toHaveLength(3);
  });
});

describe("verdictPost", () => {
  test("names the project and links its public page, with no reviewer or note", () => {
    const post = verdictPost("My <Rocket>", "ship123");
    expect(post.text).toBe("Approved on LOADOUT: My ‹Rocket›");
    expect(post.href).toBe("/dashboard/explore/ship123");
    expect(Object.keys(post).sort()).toEqual(["href", "text"]);
  });

  test("encodes the id so the link stays a path on the site", () => {
    expect(verdictPost("x", "a/b?c").href).toBe("/dashboard/explore/a%2Fb%3Fc");
  });
});

describe("pushPost", () => {
  test("one header line and one line per commit", () => {
    const text = pushPost(2, [
      { sha: "abc1234", subject: "Fix the thing" },
      { sha: "def5678", subject: "Add a test" },
    ]);
    expect(text).toBe("Pushed to main: 2 commits\nabc1234 Fix the thing\ndef5678 Add a test");
  });

  test("uses the singular for one commit", () => {
    expect(pushPost(1, [{ sha: "abc1234", subject: "Only" }]).split("\n")[0]).toBe("Pushed to main: 1 commit");
  });

  test("caps the lines and says how many are left", () => {
    const commits = Array.from({ length: 13 }, (_, i) => ({ sha: `sha${i}`, subject: `commit ${i}` }));
    const lines = pushPost(13, commits).split("\n");
    expect(lines).toHaveLength(1 + 10 + 1);
    expect(lines[lines.length - 1]).toBe("and 3 more");
  });

  test("a subject is neutralised and cut to 40 characters", () => {
    const long = `<!here> ${"x".repeat(80)}`;
    const line = pushPost(1, [{ sha: "abc1234", subject: long }]).split("\n")[1];
    expect(line.startsWith("abc1234 ‹!here› ")).toBe(true);
    expect(Array.from(line.slice("abc1234 ".length)).length).toBe(40);
  });

  test("a commit without a usable id keeps its subject only", () => {
    expect(pushPost(1, [{ sha: "", subject: "No id" }])).toBe("Pushed to main: 1 commit\nNo id");
  });

  test("ten full lines stay under the 600 character outbox limit", () => {
    const commits = Array.from({ length: 10 }, (_, i) => ({ sha: `abc${String(i).padStart(4, "0")}`, subject: "y".repeat(200) }));
    const text = pushPost(99, commits);
    expect(text.length).toBeLessThanOrEqual(600);
    expect(text.split("\n").at(-1)).toBe("and 89 more");
  });
});

describe("mergePost", () => {
  test("number, title and author on one line", () => {
    expect(mergePost(42, "Add the shop", "builder")).toBe("Merged PR #42 into main: Add the shop (by builder)");
  });

  test("the title and author are neutralised", () => {
    const text = mergePost(7, "<https://x.example|fine>", "<@U1234567>");
    expect(text).not.toContain("<");
    expect(text).toBe("Merged PR #7 into main: ‹https://x.example|fine› (by ‹@U1234567›)");
  });
});
