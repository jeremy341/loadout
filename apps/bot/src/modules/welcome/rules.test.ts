import { describe, expect, test } from "bun:test";
import { HELP_CHANNEL, MEMBER_ID } from "../_testkit";
import { pingText, welcomeText } from "./rules";

describe("welcome text", () => {
  test("every greeting mentions the new member, says where to ask, and stays one line", () => {
    for (const r of [0, 0.4, 0.8, 0.999, 1]) {
      const text = welcomeText(MEMBER_ID, HELP_CHANNEL, r);
      expect(text).toContain(`<@${MEMBER_ID}>`);
      expect(text).toContain(`<#${HELP_CHANNEL}>`);
      expect(text).not.toContain("\n");
    }
  });

  test("with no help channel configured it names the help channel without a link", () => {
    const text = welcomeText(MEMBER_ID, "", 0);
    expect(text).toContain("the help channel");
    expect(text).not.toContain("<#");
  });

  test("the ping names the staff member", () => {
    expect(pingText("U0000000STF")).toContain("<@U0000000STF>");
  });
});
