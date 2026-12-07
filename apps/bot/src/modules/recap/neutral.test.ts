import { describe, expect, test } from "bun:test";
import { labelPeople, mentionsKnownName, nameParts, neutraliseText } from "./neutral";

const people = labelPeople([
  { id: "U0000000AA", name: "Ada Lovelace" },
  { id: "U0000000BB", name: "Grace" },
]);

describe("neutral labels", () => {
  test("people are labelled in the order they first appear", () => {
    expect(people.get("U0000000AA")?.label).toBe("Person 1");
    expect(people.get("U0000000BB")?.label).toBe("Person 2");
  });

  test("mentions become the label of a known author or 'someone', and channels, links and broadcasts go too", () => {
    const text = neutraliseText("<@U0000000AA> and <@U0000000ZZ> in <#C0000000X|general> see <https://x.example|x> and https://y.example/p @here", people);
    expect(text).toBe("Person 1 and someone in a channel see a link and a link");
  });

  test("names of known authors are replaced whatever their case, longest name first", () => {
    expect(neutraliseText("Ada Lovelace said Grace is nice, ada again", people)).toBe("Person 1 said Person 2 is nice, Person 1 again");
  });

  test("email addresses and Slack ids are removed as well", () => {
    expect(neutraliseText("mail kid@example.com or see U0000000CC", people)).toBe("mail [email] or see [slack-id]");
  });

  test("name parts of three letters or more count as names, and short parts do not", () => {
    expect(nameParts("Ada Lovelace")).toEqual(["Ada Lovelace", "Ada", "Lovelace"]);
    expect(nameParts("Al Bo")).toEqual(["Al Bo"]);
    // An ordinary word in a display name is not a name on its own.
    expect(nameParts("The Goose")).toEqual(["The Goose", "Goose"]);
  });
});

describe("known names in output", () => {
  test("a known name in the output is detected as a whole word only", () => {
    expect(mentionsKnownName("Ada wrote it", people)).toBe(true);
    expect(mentionsKnownName("Person 1 wrote it", people)).toBe(false);
    expect(mentionsKnownName("Gracey wrote it", people)).toBe(false);
    expect(mentionsKnownName("Someone wrote it", people)).toBe(false);
  });
});
