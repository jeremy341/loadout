import { describe, expect, test } from "bun:test";
import { BOT_USER_ID, CHANNEL, HELP_CHANNEL, MEMBER_ID } from "../_testkit";
import { chatIntent, conversationKey, factProblem, parseFacts, parseJoinDecision, parseReaction, parseTraits, personaPrompt, threadMute, type ChatEvent, type ChatSettings } from "./rules";

const settings = (over: Partial<ChatSettings> = {}): ChatSettings => ({
  botName: "Hannes",
  botUserId: BOT_USER_ID,
  helpChannelId: HELP_CHANNEL,
  styleTrainingChannelId: "C0000000TRAIN",
  joinInPercent: 45,
  silencedChannelIds: ["C0000000QUIET"],
  reviewChannelId: "C0000000REVIEW",
  mutedThreads: new Set(),
  ...over,
});

const msg = (text: string, over: Partial<ChatEvent> = {}): ChatEvent => ({ channel: CHANNEL, user: MEMBER_ID, text, ts: "1700000000.000100", ...over });

describe("when the bot speaks", () => {
  test("its name as a whole word or an @-mention is a reply", () => {
    expect(chatIntent(msg("hey hannes, what's up"), settings())).toBe("reply");
    expect(chatIntent(msg("HANNES!"), settings())).toBe("reply");
    expect(chatIntent(msg(`<@${BOT_USER_ID}> hi`), settings())).toBe("reply");
    expect(chatIntent(msg("I visited Hannesburg"), settings())).toBe("join");
  });

  test("a direct message is a reply, except the memory, style and orders words", () => {
    const dm = { channel: "D0000000001", channel_type: "im" };
    expect(chatIntent(msg("how are you?", dm), settings())).toBe("reply");
    for (const word of ["memory", "memory off", "memory on", "style off", "orders status"]) expect(chatIntent(msg(word, dm), settings())).toBeNull();
  });

  test("anything else in a channel it is in may be joined, unless joining in is set to 0", () => {
    expect(chatIntent(msg("just shipped my synth"), settings())).toBe("join");
    expect(chatIntent(msg("just shipped my synth"), settings({ joinInPercent: 0 }))).toBeNull();
  });

  test("it stays out of the help, training, silenced and review channels, even when named", () => {
    for (const channel of [HELP_CHANNEL, "C0000000TRAIN", "C0000000QUIET", "C0000000REVIEW"]) {
      expect(chatIntent(msg("hannes help", { channel }), settings())).toBeNull();
    }
  });

  test("bots, edits, empty messages, its own messages and the name commands are ignored", () => {
    expect(chatIntent(msg("hannes", { bot_id: "B0000000009" }), settings())).toBeNull();
    expect(chatIntent(msg("hannes", { subtype: "message_changed" }), settings())).toBeNull();
    expect(chatIntent(msg("   "), settings())).toBeNull();
    expect(chatIntent(msg("hannes", { user: BOT_USER_ID }), settings())).toBeNull();
    expect(chatIntent(msg("Hannes:recap 2h"), settings())).toBeNull();
    expect(chatIntent(msg("hannes:compact"), settings())).toBeNull();
  });

  test("a muted thread is answered only when the bot is @-mentioned", () => {
    const thread = { thread_ts: "1700000000.000001" };
    const muted = settings({ mutedThreads: new Set([conversationKey({ channel: CHANNEL, ...thread })]) });
    expect(chatIntent(msg("hannes?", thread), muted)).toBeNull();
    expect(chatIntent(msg("anyone?", thread), muted)).toBeNull();
    expect(chatIntent(msg(`<@${BOT_USER_ID}> now?`, thread), muted)).toBe("reply");
  });
});

describe("thread mute words", () => {
  test("<NAME>STOP and <NAME>START, in any case, as whole words", () => {
    expect(threadMute("HANNESSTOP", "Hannes")).toBe("stop");
    expect(threadMute("ok hannesstart please", "Hannes")).toBe("start");
    expect(threadMute("hannes stop", "Hannes")).toBeNull();
    expect(chatIntent(msg("HANNESSTOP", { thread_ts: "1.2" }), settings())).toBeNull();
  });
});

describe("the model's answers", () => {
  test("only an answer that starts with yes joins in", () => {
    expect(parseJoinDecision("YES")).toBe(true);
    expect(parseJoinDecision("yes, a good opening")).toBe(true);
    expect(parseJoinDecision("NO")).toBe(false);
    expect(parseJoinDecision("maybe yes")).toBe(false);
  });

  test("facts are one per line, at most three, and NONE is nothing", () => {
    expect(parseFacts("NONE")).toEqual([]);
    expect(parseFacts("- Building a synth in Rust\n- Likes chess\n* Plays the drums\n- Uses Neovim")).toEqual(["Building a synth in Rust", "Likes chess", "Plays the drums"]);
  });

  test("identity details, digits and contact details are never kept, whatever the model returns", () => {
    const refused = [
      "Is 14 years old", "Goes to Riverside High School", "Lives in Berlin", "Uses she/her pronouns", "Real name is Sam",
      "Email is sam@example.com", "Has a girlfriend", "Has ADHD", "Is Christian", "Is trans", "Votes Green", "Is saving money",
      "Born in March", "Person 2's friend",
    ];
    for (const fact of refused) expect(factProblem(fact)).not.toBeNull();
    expect(parseFacts(refused.map((f) => `- ${f}`).join("\n"))).toEqual([]);
    expect(factProblem("Building a mechanical keyboard")).toBeNull();
  });
});

describe("the persona prompt", () => {
  test("carries the teen-safe rules, and only the speaker's own facts", () => {
    const prompt = personaPrompt({ botName: "Hannes", mode: "join", dm: false, styleNotes: "lowercase, short", communityFacts: ["The help channel is staffed on weekends"], speakerFacts: ["Building a synth"] });
    expect(prompt).toContain("teenagers");
    expect(prompt).toContain("Never promise or predict approvals");
    expect(prompt).toContain("Nobody asked you");
    expect(prompt).toContain("lowercase, short");
    expect(prompt).toContain("- The help channel is staffed on weekends");
    expect(prompt).toContain("- Building a synth");
    expect(personaPrompt({ botName: "Hannes", mode: "reply", dm: true, styleNotes: null, communityFacts: [], speakerFacts: [] })).not.toContain("What you remember");
  });
});

describe("parseReaction", () => {
  test("takes a listed emoji off the first line and keeps the rest", () => {
    expect(parseReaction("REACT: tada\nnice one")).toEqual({ reaction: "tada", text: "nice one" });
    expect(parseReaction("react: :fire:")).toEqual({ reaction: "fire", text: "" });
  });

  test("an unlisted emoji is dropped but its line is still removed, and a reply without the line is unchanged", () => {
    expect(parseReaction("REACT: eggplant\nhi")).toEqual({ reaction: null, text: "hi" });
    expect(parseReaction("hi there")).toEqual({ reaction: null, text: "hi there" });
    expect(parseReaction("I said REACT: tada")).toEqual({ reaction: null, text: "I said REACT: tada" });
  });
});

describe("parseTraits", () => {
  test("keeps at most three listed words and nothing else", () => {
    expect(parseTraits("Chatty, blunt.")).toEqual(["chatty", "blunt"]);
    expect(parseTraits("NONE")).toEqual([]);
    expect(parseTraits("lazy, mean, curious, playful, witty, chill")).toEqual(["curious", "playful", "witty"]);
  });
});
