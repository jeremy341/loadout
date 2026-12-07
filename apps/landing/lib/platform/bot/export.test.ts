import { describe, expect, test } from "bun:test";
import { ERASURE_SLACK_ID_MODELS } from "../privacy";
import { BOT_EXPORT_MODELS, botExportView, emptyBotExport } from "./export";

describe("emptyBotExport", () => {
  test("a person with no Slack id exports no consent, no facts and no opt-out", () => {
    expect(emptyBotExport()).toEqual({ memoryConsent: false, memoryFacts: [], styleOptOut: false });
  });

  test("answers a fresh object each time, so a caller cannot change a shared one", () => {
    const first = emptyBotExport();
    first.memoryFacts.push({ text: "x", createdAt: "", updatedAt: "" });
    expect(emptyBotExport().memoryFacts).toEqual([]);
  });
});

describe("botExportView", () => {
  test("keeps the consent, each fact's text and two times, and the style opt-out", () => {
    const fact = {
      id: "m1",
      text: "Runs the robotics club",
      sourceTs: "1733050800.000100",
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
    };
    expect(botExportView({ optedIn: true, facts: [fact] }, true)).toEqual({
      memoryConsent: true,
      memoryFacts: [{ text: "Runs the robotics club", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-02T10:00:00.000Z" }],
      styleOptOut: true,
    });
  });

  test("drops the fact id and the Slack timestamp, which are internal", () => {
    const [out] = botExportView({ optedIn: false, facts: [{ id: "m1", sourceTs: "1.2", text: "t", createdAt: "a", updatedAt: "b" }] }, false).memoryFacts;
    expect(Object.keys(out ?? {}).sort()).toEqual(["createdAt", "text", "updatedAt"]);
  });

  test("no consent, no facts and no opt-out is the same as the empty export", () => {
    expect(botExportView({ optedIn: false, facts: [] }, false)).toEqual(emptyBotExport());
  });
});

describe("BOT_EXPORT_MODELS", () => {
  test("covers every Slack-keyed bot model that the erasure plan names, and no other", () => {
    expect([...BOT_EXPORT_MODELS].sort()).toEqual([...ERASURE_SLACK_ID_MODELS].sort());
  });
});
