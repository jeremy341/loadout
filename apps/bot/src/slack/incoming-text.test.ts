import { describe, expect, test } from "bun:test";
import { userText } from "./egress";
import { plainSlackText } from "./incoming-text";

describe("plainSlackText", () => {
  test("Slack's escaped characters come back once, so they are not escaped twice on the way out", () => {
    expect(plainSlackText("fish &amp; chips &lt;3 a&gt;b")).toBe("fish & chips <3 a>b");
    // Typed "&amp;" arrives as "&amp;amp;" and stays "&amp;".
    expect(plainSlackText("&amp;amp;")).toBe("&amp;");
    expect<string>(userText(plainSlackText("fish &amp; chips"))).toBe("fish &amp; chips");
  });

  test("mentions and channels become plain words", () => {
    expect(plainSlackText("ask <@U0123456789|ada> or <@W0123456789>")).toBe("ask @ada or @W0123456789");
    expect(plainSlackText("see <#C0123456789|help> and <#C0123456789>")).toBe("see #help and #C0123456789");
    expect(plainSlackText("<!here> <!channel> <!subteam^S0123|@devs> <!date^1392734382^{date}|Feb 18>")).toBe("@here @channel @devs Feb 18");
  });

  test("a link shows its address, and a label that differs from the address is shown with it", () => {
    expect(plainSlackText("<https://example.com/a>")).toBe("https://example.com/a");
    expect(plainSlackText("<http://evil.com|evil.com>")).toBe("evil.com");
    expect(plainSlackText("<mailto:a@b.co|a@b.co>")).toBe("a@b.co");
    expect(plainSlackText("<https://evil.test/x|click &amp; see>")).toBe("click & see (https://evil.test/x)");
  });

  test("after the decode, userText still stops every ping and link", () => {
    const raw = "<!channel> <@U0123456789|ada> &lt;!here&gt; &lt;@U0123456789&gt; <https://evil.test|click>";
    const out: string = userText(plainSlackText(raw), { defangDomains: true });
    expect(out).not.toMatch(/<[!@#h]/);
    expect(out).toContain("@\u200bchannel");
    expect(out).toContain("&lt;!here&gt;");
    expect(out).toContain("&lt;@U0123456789&gt;");
    expect(out).toContain("evil[.]test");
  });
});
