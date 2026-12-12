import { describe, expect, test } from "bun:test";
import { fakeLog } from "../modules/_testkit";
import { channelRef, createSlashReply, defangDomains, escapeText, joinSafe, mention, mrkdwn, neutralise, safeLink, userText } from "./egress";

const NASTY = "<!channel> <!here> <!everyone> <@U0000000009> <#C0000000009> <https://evil.test|click> a|b";

describe("neutralise", () => {
  test("no angle bracket survives, so no mention, broadcast or link can form", () => {
    const out = neutralise(NASTY);
    expect(out).not.toContain("<");
    expect(out).not.toContain(">");
    expect(out).toContain("&lt;!channel&gt;");
  });

  test("ampersands are escaped first, so typed entities show as typed", () => {
    expect(neutralise("a < b & c > d")).toBe("a &lt; b &amp; c &gt; d");
    expect(neutralise("&lt;")).toBe("&amp;lt;");
  });

  test("plain @channel, @here and @everyone are broken in any case", () => {
    for (const word of ["@channel", "@HERE", "@Everyone"]) {
      const out = neutralise(`hi ${word} now`);
      expect(out).not.toContain(word);
      expect(out.replace(/\u200b/g, "")).toBe(`hi ${word} now`);
    }
    expect(neutralise("@channelling")).toBe("@channelling");
  });
});

describe("userText", () => {
  test("escapes and strips hidden characters but keeps ordinary text and newlines", () => {
    expect<string>(userText("line one\nline two *bold*")).toBe("line one\nline two *bold*");
    expect<string>(userText("a\u0000b\u202ec")).toBe("abc");
  });

  test("shortens before escaping, never leaving half an entity or half a pair", () => {
    expect<string>(userText("a<b<c", { max: 3 })).toBe("a&lt;b");
    expect<string>(userText("ab\u{1F600}", { max: 3 })).toBe("ab");
  });

  test("oneLine flattens line breaks and runs of spaces", () => {
    expect<string>(userText("  a \n\n b   c ", { oneLine: true })).toBe("a b c");
  });

  test("defangDomains stops bare domains from linking, and leaves versions and decimals alone", () => {
    expect<string>(userText("see bit.ly/x and evil.com", { defangDomains: true })).toBe("see bit[.]ly/x and evil[.]com");
    expect<string>(userText("v1.2 costs 3.5", { defangDomains: true })).toBe("v1.2 costs 3.5");
    expect<string>(userText("see evil.com")).toBe("see evil.com");
  });
});

describe("defangDomains", () => {
  test("handles subdomains and a scheme", () => {
    expect(defangDomains("https://login.evil.example/x")).toBe("https://login[.]evil[.]example/x");
  });
});

describe("escapeText", () => {
  test("developer copy with angle brackets shows them literally", () => {
    expect<string>(escapeText("Use: /loadout-ask <question>")).toBe("Use: /loadout-ask &lt;question&gt;");
  });
});

describe("mrkdwn", () => {
  test("keeps the author's literal markup and inserts safe values", () => {
    const text = mrkdwn`${mention("U0000000004")} shipped ${userText("<!channel> Synth")}: ${3}`;
    expect<string>(text).toBe("<@U0000000004> shipped &lt;!channel&gt; Synth: 3");
  });

  test("a plain string value is a compile error", () => {
    const plain = "<!channel>";
    // @ts-expect-error a string that was not escaped cannot be interpolated
    mrkdwn`${plain}`;
  });
});

describe("joinSafe", () => {
  test("skips empty parts so an optional piece leaves no gap", () => {
    expect<string>(joinSafe([escapeText("a"), escapeText(""), escapeText("b")], " ")).toBe("a b");
    expect<string>(joinSafe([escapeText("a"), escapeText("b")])).toBe("a\nb");
  });
});

describe("mention and channelRef", () => {
  test("a valid id becomes markup, anything else becomes a plain word", () => {
    expect<string>(mention("U0000000004")).toBe("<@U0000000004>");
    expect<string>(mention("U1> <!channel")).toBe("someone");
    expect<string>(channelRef("C0000000003")).toBe("<#C0000000003>");
    expect<string>(channelRef("C1|x")).toBe("a channel");
  });
});

describe("safeLink", () => {
  test("a plain https address is shown as itself", () => {
    expect<string>(safeLink("https://site.test/p")).toBe("<https://site.test/p>");
    expect<string>(safeLink("https://site.test/p?a=1&b=2")).toBe("<https://site.test/p?a=1&amp;b=2>");
  });

  test("a label is escaped and bare domains in it are defanged", () => {
    expect<string>(safeLink("https://site.test/p", "my <!channel> page")).toBe("<https://site.test/p|my &lt;!channel&gt; page>");
    expect<string>(safeLink("https://evil.test/x", "paypal.com")).toBe("<https://evil.test/x|paypal[.]com>");
    expect<string>(safeLink("https://site.test/p", "a|b")).toBe("<https://site.test/p|a¦b>");
  });

  test("a label that is exactly the host is kept as it is", () => {
    expect<string>(safeLink("https://site.test/p", "site.test")).toBe("<https://site.test/p|site.test>");
  });

  test("addresses that could break the link or change its meaning give no link", () => {
    const bad = [
      "http://site.test/p",
      "javascript:alert(1)",
      "https://site.test/x><!channel>",
      "https://site.test/x|label",
      "https://site.test/x!",
      "https://site.test/x y",
      "https://user:pw@site.test/",
      "https://",
      "not a url",
      "",
    ];
    for (const url of bad) expect<string>(safeLink(url)).toBe("");
    expect<string>(safeLink("https://site.test/x><!channel>", "evil.com <!here>")).toBe("evil[.]com &lt;!here&gt;");
  });
});

describe("createSlashReply", () => {
  test("answers privately by default and says whether Slack took it", async () => {
    const sent: unknown[] = [];
    const reply = createSlashReply({ respond: async (m) => void sent.push(m), log: fakeLog(), name: "/x" });
    expect(await reply({ text: escapeText("hi") })).toBe(true);
    expect(sent).toEqual([{ text: "hi", response_type: "ephemeral" }]);
  });

  test("a failing respond is logged, never thrown, and never turned into a public post", async () => {
    const log = fakeLog();
    const reply = createSlashReply({
      respond: async () => {
        throw new Error("expired response_url");
      },
      log,
      name: "/loadout-ping",
    });
    expect(await reply({ text: escapeText("private") })).toBe(false);
    expect(log.events).toEqual([{ level: "warn", event: "command.respond_failed", fields: { name: "/loadout-ping" } }]);
  });
});
