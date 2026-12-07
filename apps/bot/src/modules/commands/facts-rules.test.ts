import { describe, expect, test } from "bun:test";
import { escapeText } from "../../slack/egress";
import { FACT_TEXT_MAX, factListText, factScreenProblem, factVerb, parseFactCommand, plainFactText } from "./facts-rules";

const SITE = "https://site.test";
const screen = (text: string) => factScreenProblem(text, SITE);

describe("the /loadout-fact subcommand", () => {
  test("the first word picks the subcommand, in any case", () => {
    expect(factVerb("add The help channel is for questions.")).toBe("add");
    expect(factVerb("REMOVE f1")).toBe("remove");
    expect(factVerb("  list  ")).toBe("list");
    expect(factVerb("addition of things")).toBeNull();
    expect(factVerb("help")).toBeNull();
    expect(factVerb("")).toBeNull();
  });

  test("add needs text and keeps it trimmed", () => {
    expect(parseFactCommand("add   The help channel is for questions.  ")).toEqual({ verb: "add", text: "The help channel is for questions." });
    expect(parseFactCommand("add")).toBeNull();
    expect(parseFactCommand("add   ")).toBeNull();
  });

  test("remove needs exactly one id, and list takes nothing", () => {
    expect(parseFactCommand("remove fact_12")).toEqual({ verb: "remove", id: "fact_12" });
    expect(parseFactCommand("remove")).toBeNull();
    expect(parseFactCommand("remove f1 f2")).toBeNull();
    expect(parseFactCommand("remove " + "x".repeat(65))).toBeNull();
    expect(parseFactCommand("list")).toEqual({ verb: "list" });
    expect(parseFactCommand("list now")).toBeNull();
    expect(parseFactCommand("bogus")).toBeNull();
  });
});

describe("the screen a fact passes before the site gets it", () => {
  test("ordinary community facts pass", () => {
    expect(screen("The help channel is for questions about the docs.")).toBeNull();
    expect(screen("Ore is the community currency.")).toBeNull();
    expect(screen("The ship log is in the staff channel.")).toBeNull();
    // A link to a page on the site, with no doc path, is a plain page.
    expect(screen("Ship details are on https://site.test/ships")).toBeNull();
  });

  test("an email, a phone number and a Slack id or mention are refused as contact details", () => {
    expect(screen("Ask jane@example.com for access")).toContain("contact detail");
    expect(screen("Call +44 20 7946 0958 for help")).toContain("contact detail");
    expect(screen("Ask <@U0000000002> about it")).toContain("contact detail");
    expect(screen("Ask U0000000002 about it")).toContain("contact detail");
  });

  test("a plain @name and a Slack special mention are refused", () => {
    expect(screen("Message @helper1 for help")).toContain("contact detail");
    expect(screen("Ping <!channel> about the event")).toContain("contact detail");
  });

  test("a long run of digits is refused, and an ISO date counts as one (the phone pattern is broad)", () => {
    expect(screen("Order 123456789 by Friday")).toContain("long number");
    expect(screen("The event is on 2026-12-07")).toContain("long number");
    // A short number is not a phone number.
    expect(screen("The room seats 40 people")).toBeNull();
  });

  test("a street address of the common forms is refused", () => {
    expect(screen("The office is at 12 Main Street")).toContain("street address");
    expect(screen("The meeting room is Hauptstrasse 5")).toContain("street address");
    // Lower case "way" in an ordinary sentence is not a street.
    expect(screen("Earn 1 way of joining in")).toBeNull();
  });

  test("a link that is not a plain page on this site is refused, and so is a doc path", () => {
    expect(screen("See https://example.com/profile")).toContain("link");
    expect(screen("Read https://site.test/docs/ore for more")).toContain("link");
    expect(screen("Visit www.example.org")).toContain("link");
  });

  test("the length limit counts characters, not UTF-16 units", () => {
    expect(screen("a".repeat(FACT_TEXT_MAX))).toBeNull();
    expect(screen("a".repeat(FACT_TEXT_MAX + 1))).toContain("300 characters");
    expect(screen("\u{1F600}".repeat(FACT_TEXT_MAX))).toBeNull();
  });

  test("blank text is refused", () => {
    expect(screen("   ")).toContain("Add the fact text");
  });
});

describe("the list text", () => {
  test("one line per fact, with its id, and an empty list says so", () => {
    expect(factListText([])).toBe(escapeText("No community facts yet."));
    const text = factListText([
      { id: "f1", text: "The help channel is for questions.", createdAt: "2026-12-07T10:00:00.000Z" },
      { id: "f2", text: "Ore is the currency.\nSecond line", createdAt: "2026-12-07T10:00:00.000Z" },
    ]);
    expect(text.split("\n")).toEqual(["f1: The help channel is for questions.", "f2: Ore is the currency. Second line"]);
  });

  test("a fact that names a Slack special mention is escaped, so it cannot ping anyone", () => {
    const text = factListText([{ id: "f1", text: "Say <!channel> and <@U0000000002> never", createdAt: "2026-12-07T10:00:00.000Z" }]);
    expect(text).not.toContain("<!channel>");
    expect(text).not.toContain("<@U0000000002>");
  });
});

describe("plain fact text", () => {
  test("a channel mention keeps its name and passes the screen", () => {
    const text = plainFactText("<#C0123456789|help> is for questions &amp; answers");
    expect(text).toBe("#help is for questions & answers");
    expect(factScreenProblem(text, "https://loadout.example")).toBeNull();
  });

  test("a person mention is still refused", () => {
    expect(factScreenProblem(plainFactText("Ask <@U0123456789> about this"), "https://loadout.example")).not.toBeNull();
  });
});
