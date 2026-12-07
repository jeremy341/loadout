import { describe, expect, test } from "bun:test";
import { isPersonEvent, isTrainingRequest, parseTrainingCommand, styleDmWord, trainingRest, STYLE_BUFFER_MAX, STYLE_INTERVAL_MS } from "./command";

describe("training requests", () => {
  test("a message that starts with the bot's name and :train is a request, matched whole", () => {
    expect(isTrainingRequest("Hannes:train start", "Hannes")).toBe(true);
    expect(isTrainingRequest("  hannes:TRAIN status", "Hannes")).toBe(true);
    expect(isTrainingRequest("Hannes:trainer start", "Hannes")).toBe(false);
    expect(isTrainingRequest("hi Hannes:train start", "Hannes")).toBe(false);
  });

  test("the rest is the command after the trigger, trimmed", () => {
    expect(trainingRest("Hannes:train   stop clear ", "Hannes")).toBe("stop clear");
    expect(trainingRest("Hannes:train", "Hannes")).toBe("");
    expect(trainingRest("Hannes:recap 2h", "Hannes")).toBeNull();
  });

  test("only start, status, stop and stop clear are commands", () => {
    expect(parseTrainingCommand("start")).toBe("start");
    expect(parseTrainingCommand("STATUS")).toBe("status");
    expect(parseTrainingCommand("stop")).toBe("stop");
    expect(parseTrainingCommand("Stop   Clear")).toBe("stop clear");
    expect(parseTrainingCommand("clear")).toBeNull();
    expect(parseTrainingCommand("")).toBeNull();
    expect(parseTrainingCommand("start now")).toBeNull();
  });
});

describe("style opt-out words", () => {
  test("exactly 'style off' or 'style on', in any case, with the spaces at the ends trimmed", () => {
    expect(styleDmWord("style off")).toBe("off");
    expect(styleDmWord(" Style ON ")).toBe("on");
    expect(styleDmWord("style off please")).toBeNull();
    expect(styleDmWord("style")).toBeNull();
    expect(styleDmWord("orders off")).toBeNull();
  });
});

describe("person events", () => {
  test("a person's message has a user, and is not a bot, an edit or a join", () => {
    expect(isPersonEvent({ user: "U1" })).toBe(true);
    expect(isPersonEvent({ user: "U1", subtype: "message_changed" })).toBe(false);
    expect(isPersonEvent({ user: "U1", bot_id: "B1" })).toBe(false);
    expect(isPersonEvent({})).toBe(false);
  });
});

test("the limits are the ones the brief set", () => {
  expect(STYLE_BUFFER_MAX).toBe(300);
  expect(STYLE_INTERVAL_MS).toBe(6 * 60 * 60_000);
});
