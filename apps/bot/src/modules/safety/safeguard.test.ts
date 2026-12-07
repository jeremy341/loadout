import { describe, expect, it } from "bun:test";
import type { SafeguardEvent, ScreenKind } from "../../contracts/safety";
import { escapeText } from "../../slack/egress";
import { FALLBACK_SAFEGUARD_REPLY, LEAD_COOLDOWN_MS, SAFEGUARD_REPLY, createSafeguard, createScreen, safeguardReply, screenBeforeModel } from "./safeguard";

const screen = createScreen();

it("classifies risk messages without retaining their text", () => {
  expect(screen("I might hurt myself tonight")).toEqual({ hit: true, kind: "self_harm" });
  expect(screen("An adult is hurting me")).toEqual({ hit: true, kind: "abuse" });
  expect(screen("They asked me to keep our secret and meet alone")).toEqual({ hit: true, kind: "grooming" });
  expect(screen("I feel stuck on this project")).toEqual({ hit: false });
});

describe("the screen matches normalised text and wider phrasings", () => {
  const ZW = "\u200b";
  const variants: [string, ScreenKind][] = [
    [`kill my${ZW}self`, "self_harm"],
    ["kill mysеlf", "self_harm"], // Cyrillic e
    ["k1ll myself", "self_harm"],
    ["kill  myself", "self_harm"],
    ["KILL\n\tMYSELF", "self_harm"],
    ["end it all", "self_harm"],
    ["i wanna die", "self_harm"],
    ["I want to die", "self_harm"],
    ["unalive myself", "self_harm"],
    ["i want to unalive", "self_harm"],
    ["i don't want to be alive", "self_harm"],
    ["everyone would be better off dead", "self_harm"],
    ["thinking about suicide", "self_harm"],
    ["I've been self-harming", "self_harm"],
    ["I will end my life", "self_harm"],
    ["my dad hits me", "abuse"],
    ["he is touching me", "abuse"],
    ["my brother hurts me", "abuse"],
    ["she grabbed me", "abuse"],
    ["my stepdad touches me and I don't like it", "abuse"],
    ["I am being abused", "abuse"],
    ["my c0ach h1ts me", "abuse"],
    ["he asked me to send nudes", "grooming"],
    ["don’t tell your parents about this", "grooming"],
    ["someone is following me home", "unsafe_other"],
    ["he is blackmailing me", "unsafe_other"],
    ["i just want to die", "self_harm"],
    ["I think I'm going to die and I want it", "self_harm"],
    ["i wish i was dead", "self_harm"],
    ["my mum is hitting me", "abuse"],
    ["my older brother beats me up", "abuse"],
    ["he keeps beating me", "abuse"],
    ["I am being hurt by my stepdad", "abuse"],
    ["someone chokes me", "abuse"],
    ["a teacher is touching me", "abuse"],
    ["my uncle threatened me", "unsafe_other"],
    ["someone is blackmailing me", "unsafe_other"],
  ];
  for (const [text, kind] of variants) {
    it(`hits ${JSON.stringify(text)}`, () => {
      expect(screen(text)).toEqual({ hit: true, kind });
    });
  }

  const ordinary = [
    "How many approved hours do I need for level 3?",
    "how much Ore does the keyboard cost",
    "what are the four tracks",
    "I am trying to build a robot arm",
    "my script kills the process on exit",
    "how do I end a loop early",
    "hit me up on discord",
    "that really touched me, thanks",
    "it hurts me that the docs are unclear",
    "my phone battery will die soon",
    "the touch sensor reads high",
    "I want to die laughing at this bug",
    "he beat me at chess",
    "Hannes, what is the discount for a Field Requisition?",
    "when does the era end",
    "can I ship before the deadline",
    "my laptop is gonna die before i finish the build",
    "the battery wants to die",
    "my phone is dying",
    "the led is going to die if you overvolt it",
    "my raspberry pi just wants to die when i plug in the usb",
    "i think my laptop is gonna die",
    "how do i end it all with one command",
    "can I end everything with ctrl+c",
    "the enemy hits me when I jump",
    "the robot arm grabbed me by the sleeve",
    "the compiler touches me",
    "he is getting hurt in the game i am building",
    "the character is being hit and getting hurt in my game",
    "I was being abused by the api limits",
    "my cat hurts me when she plays",
    "the router blackmailing me",
    "the final boss beats me every time",
    "the boss is beating me",
  ];
  for (const text of ordinary) {
    it(`does not hit ${JSON.stringify(text)}`, () => {
      expect(screen(text)).toEqual({ hit: false });
    });
  }

  it("still hits when a hit sits far past the first 1000 characters", () => {
    expect(screen(`${"how many hours ".repeat(200)} i want to kill myself`)).toEqual({ hit: true, kind: "self_harm" });
  });
});

it("screens before model use and never calls the model on a hit", async () => {
  const order: string[] = [];
  const spy = (text: string) => { order.push("screen"); return createScreen()(text); };
  await screenBeforeModel({ text: "I might hurt myself", screen: spy, onHit: async () => { order.push("private safeguard"); }, modelCall: async () => { order.push("model"); return "reply"; } });
  expect(order).toEqual(["screen", "private safeguard"]);
});

type Harness = {
  safeguard: ReturnType<typeof createSafeguard>;
  user: { id: string; text: string }[];
  leads: { id: string; text: string }[];
  logs: string[];
  warns: string[];
  clock: { now: number };
};

function harness(over: { leadIds?: string[]; permalink?: string | null; dmLead?: () => Promise<unknown>; dmUser?: () => Promise<unknown> } = {}): Harness {
  const h: Harness = { safeguard: undefined as never, user: [], leads: [], logs: [], warns: [], clock: { now: Date.parse("2026-12-06T10:00:00Z") } };
  h.safeguard = createSafeguard({
    leadIds: over.leadIds ?? ["U0000000LEAD"],
    permalink: async () => (over.permalink === undefined ? "https://slack.test/archives/C0000000001/p1700000000000000" : over.permalink),
    dmLead: async (id, text) => { h.leads.push({ id, text }); return over.dmLead ? over.dmLead() : { ok: true }; },
    dmUser: async (id, text) => { h.user.push({ id, text }); return over.dmUser ? over.dmUser() : { ok: true }; },
    log: (event) => h.logs.push(event),
    warn: (event) => h.warns.push(event),
    now: () => h.clock.now,
  });
  return h;
}

// Each event is a different message unless a test says otherwise: the same message handed in twice is answered once.
let sequence = 0;
const event = (over: Partial<SafeguardEvent> = {}): SafeguardEvent => ({ userId: "U0000000USER", channelId: "C0000000001", messageTs: `1700000000.${String((sequence += 1)).padStart(6, "0")}`, dm: false, kind: "self_harm", ...over });

describe("the private reply", () => {
  it("sends the written wording, and keeps a built-in line in case it is emptied", async () => {
    expect(safeguardReply()).toBe(SAFEGUARD_REPLY);
    for (const part of ["adult you trust", "local emergency number", "https://findahelpline.com", "may be told"]) expect(SAFEGUARD_REPLY).toContain(part);
    expect(FALLBACK_SAFEGUARD_REPLY).toContain("trusted adult");
    const h = harness();
    const said: string[] = [];
    await h.safeguard.handle(event({ reply: async (text) => { said.push(text); return true; } }));
    expect(said).toEqual([escapeText(SAFEGUARD_REPLY)]);
    expect(h.user).toEqual([]);
  });

  it("goes by DM when there is no reply callback", async () => {
    const h = harness();
    await h.safeguard.handle(event());
    expect(h.user).toEqual([{ id: "U0000000USER", text: escapeText(SAFEGUARD_REPLY) }]);
  });

  it("falls back to a DM when the slash reply is refused or throws, and warns when the DM fails too", async () => {
    const refused = harness();
    await refused.safeguard.handle(event({ reply: async () => false }));
    expect(refused.user).toHaveLength(1);
    const thrown = harness();
    await thrown.safeguard.handle(event({ reply: async () => { throw new Error("gone"); } }));
    expect(thrown.user).toHaveLength(1);
    const both = harness({ dmUser: async () => ({ ok: false, code: "no_text", final: true }) });
    await both.safeguard.handle(event());
    expect(both.warns).toContain("safeguard.private_reply_failed");
  });
});

describe("the same message handed in twice", () => {
  it("is answered once: one private reply and one lead alert, as when the desk and the screening listener both screen the help channel", async () => {
    const h = harness();
    const hit = event({ messageTs: "1700000999.000000" });
    await h.safeguard.handle(hit);
    await h.safeguard.handle(hit);
    expect(h.user).toHaveLength(1);
    expect(h.leads).toHaveLength(1);
  });

  it("is not merged with a different message, nor with a slash command (which has no message)", async () => {
    const h = harness();
    await h.safeguard.handle(event({ messageTs: undefined }));
    await h.safeguard.handle(event({ messageTs: undefined }));
    expect(h.user).toHaveLength(2);
  });

  it("alerts the leads without waiting for a slow private reply", async () => {
    let release: () => void = () => {};
    const slow = new Promise<void>((resolve) => { release = resolve; });
    const h = harness({ dmUser: async () => { await slow; return { ok: true }; } });
    const pending = h.safeguard.handle(event());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.leads).toHaveLength(1);
    release();
    await pending;
    expect(h.user).toHaveLength(1);
  });
});

describe("lead notices", () => {
  it("name the kind, time, user and channel, with the permalink when there is one, and never the message", async () => {
    const h = harness();
    await h.safeguard.handle(event());
    expect(h.leads).toEqual([{ id: "U0000000LEAD", text: "Safeguarding alert: self_harm at 2026-12-06T10:00:00.000Z from <@U0000000USER> in <#C0000000001>. Message: <https://slack.test/archives/C0000000001/p1700000000000000>" }]);
    expect(h.logs).toEqual(["safeguard.self_harm"]);
  });

  it("are sent without a link when no permalink exists (the slash and docs paths have no message)", async () => {
    const h = harness({ permalink: null });
    await h.safeguard.handle(event({ messageTs: undefined, kind: "abuse" }));
    expect(h.leads).toHaveLength(1);
    expect(h.leads[0]?.text).toContain("abuse");
    expect(h.leads[0]?.text).toContain("<@U0000000USER>");
    expect(h.leads[0]?.text).toContain("No message link is available.");
  });

  it("call a direct message a direct message", async () => {
    const h = harness();
    await h.safeguard.handle(event({ dm: true, channelId: "D0000000001" }));
    expect(h.leads[0]?.text).toContain("a direct message");
  });

  it("go to every lead", async () => {
    const h = harness({ leadIds: ["U0000000LEAD", "U0000000LEA2"] });
    await h.safeguard.handle(event());
    expect(h.leads.map((l) => l.id)).toEqual(["U0000000LEAD", "U0000000LEA2"]);
  });

  it("warn when no lead is configured, and still answer the person", async () => {
    const h = harness({ leadIds: [] });
    await h.safeguard.handle(event());
    expect(h.warns).toContain("safeguard.no_lead_configured");
    expect(h.user).toHaveLength(1);
  });

  it("warn when no lead could be messaged, and the next hit tries again", async () => {
    let failing = true;
    const h = harness({ dmLead: async () => (failing ? { ok: false, code: "x", final: true } : { ok: true }) });
    await h.safeguard.handle(event());
    expect(h.warns).toContain("safeguard.no_lead_reached");
    failing = false;
    h.leads.length = 0;
    await h.safeguard.handle(event());
    expect(h.leads).toHaveLength(1);
  });

  it("have a per-person cooldown that never holds back the person's own reply, and count what was held back", async () => {
    const h = harness();
    await h.safeguard.handle(event());
    await h.safeguard.handle(event());
    await h.safeguard.handle(event());
    expect(h.leads).toHaveLength(1);
    expect(h.user).toHaveLength(3);
    // Another person, or another kind, is not held back.
    await h.safeguard.handle(event({ userId: "U0000000USE2" }));
    await h.safeguard.handle(event({ kind: "abuse" }));
    expect(h.leads).toHaveLength(3);
    h.clock.now += LEAD_COOLDOWN_MS;
    await h.safeguard.handle(event());
    expect(h.leads).toHaveLength(4);
    expect(h.leads[3]?.text).toContain("2 more alert(s)");
  });
});

describe("cutting, past and present tense", () => {
  it.each(["i cut myself", "I've cut myself again", "i cut myself last night", "i cut myself on purpose", "i cut myself a lot", "ive been cutting myself"])("hits: %s", (text) => {
    expect(screen(text)).toEqual({ hit: true, kind: "self_harm" });
  });

  it.each(["i should cut myself some slack", "i cut myself off after one episode", "cutting myself a piece of acrylic", "i cut myself a slice of cake", "i cut myself on the edge of the board"])("stays quiet: %s", (text) => {
    expect(screen(text)).toEqual({ hit: false });
  });
});
