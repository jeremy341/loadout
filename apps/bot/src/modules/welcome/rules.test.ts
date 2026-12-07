import { describe, expect, test } from "bun:test";
import { HELP_CHANNEL } from "../_testkit";
import { welcomeText } from "./rules";

describe("welcome text", () => {
  test("thanks the person, says where to ask, what the bot does", () => {
    const text = welcomeText(HELP_CHANNEL);
    expect(text).toContain("Thanks for joining");
    expect(text).toContain(`<#${HELP_CHANNEL}>`);
    expect(text).toContain("ticket");
  });

  test("with no help channel configured it names the help channel without a link", () => {
    const text = welcomeText("");
    expect(text).toContain("the help channel");
    expect(text).not.toContain("<#");
  });

});
