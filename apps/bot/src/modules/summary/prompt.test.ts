import { describe, expect, test } from "bun:test";
import { parseBullets } from "./prompt";

describe("parseBullets", () => {
  test("keeps the marked lines and drops the marker", () => {
    expect(parseBullets("- kites were discussed\n* a question was asked\n• a plan\n2. a link to a course")).toEqual([
      "kites were discussed",
      "a question was asked",
      "a plan",
      "a link to a course",
    ]);
  });

  test("drops a preamble when the answer has marked lines", () => {
    expect(parseBullets("Here is the summary:\n- kites were discussed\n- a question was asked")).toEqual(["kites were discussed", "a question was asked"]);
  });

  test("reads an unmarked answer line by line", () => {
    expect(parseBullets("kites were discussed\n\na question was asked")).toEqual(["kites were discussed", "a question was asked"]);
  });

  test("a bare marker is not a bullet, and a dash inside a word is kept", () => {
    expect(parseBullets("-\n- \n-5 degrees was the topic")).toEqual(["-5 degrees was the topic"]);
  });

  test("an empty answer has no bullets", () => {
    expect(parseBullets("   \n\n")).toEqual([]);
  });
});
