import { describe, expect, test } from "bun:test";
import { channelRefusal } from "./avatar/command";
import { isRecapRequest, type RecapConfig } from "./recap/command";
import { isSummaryRequest, type SummaryConfig } from "./summary/command";
import { MEMBER_ID } from "./_testkit";

const SILENCED = "C0000000SIL1";
const REVIEW = "C0000000REV1";
const OPEN = "C0000000OPN1";
const SILENCED_LIST = [SILENCED];

const recap: RecapConfig = { botName: "Hannes", helpChannelId: "", recapChannelIds: [SILENCED, REVIEW, OPEN], silencedChannelIds: SILENCED_LIST, reviewChannelId: REVIEW };
const summary: SummaryConfig = { botName: "Hannes", helpChannelId: "", summaryChannelIds: [SILENCED, REVIEW, OPEN], silencedChannelIds: SILENCED_LIST, reviewChannelId: REVIEW };
const person = (channel: string, text: string) => ({ channel, user: MEMBER_ID, text });

describe("name-triggered requests in quiet channels", () => {
  test("a recap request in an open channel is a request; in a silenced or review channel it is not", () => {
    expect(isRecapRequest(person(OPEN, "Hannes:recap 30m"), recap)).toBe(true);
    expect(isRecapRequest(person(SILENCED, "Hannes:recap 30m"), recap)).toBe(false);
    expect(isRecapRequest(person(REVIEW, "Hannes:recap 30m"), recap)).toBe(false);
  });

  test("a summary request follows the same rule", () => {
    expect(isSummaryRequest(person(OPEN, "Hannes:compact"), summary)).toBe(true);
    expect(isSummaryRequest(person(SILENCED, "Hannes:compact"), summary)).toBe(false);
    expect(isSummaryRequest(person(REVIEW, "Hannes:yesterday"), summary)).toBe(false);
  });
});

describe("the pixel avatar refusal", () => {
  test("a silenced channel is refused privately, even when it is also on the avatar list", () => {
    expect(channelRefusal({ avatarChannelIds: [SILENCED], silencedChannelIds: SILENCED_LIST }, SILENCED)).not.toBeNull();
    expect(channelRefusal({ avatarChannelIds: [OPEN], silencedChannelIds: SILENCED_LIST }, OPEN)).toBeNull();
    expect(channelRefusal({ avatarChannelIds: [OPEN] }, SILENCED)).not.toBeNull();
    expect(channelRefusal({ avatarChannelIds: [] }, OPEN)).not.toBeNull();
  });
});
