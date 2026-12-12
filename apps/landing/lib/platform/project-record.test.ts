import { describe, expect, test } from "bun:test";
import { AI_DESCRIPTION_MAX, CAPABILITY_STATEMENT_MAX, checkProjectRecordInput, OPEN_SOURCE_LICENSE_MAX } from "./project-record";

describe("checkProjectRecordInput", () => {
  test("accepts a legacy record with no new values", () => {
    expect(checkProjectRecordInput({})).toEqual({ ok: true, input: {} });
  });

  test("trims project statements and preserves an explicitly unchecked Research Mode", () => {
    expect(checkProjectRecordInput({
      capabilityStatement: "  A compiler that turns trace data into a smaller runtime.  ",
      openSourceLicense: "  MIT  ",
      researchModePresent: true,
      researchMode: null,
    })).toEqual({
      ok: true,
      input: {
        capabilityStatement: "A compiler that turns trace data into a smaller runtime.",
        openSourceLicense: "MIT",
        researchMode: false,
      },
    });
  });

  test("stores a partial AI disclosure as supplied, without requiring the other fields", () => {
    expect(checkProjectRecordInput({
      aiUseCategories: ["code-generation", "other"],
      aiEstimatedPercent: "82",
      aiGeneratedDescription: "  Generated test scaffolding.  ",
    })).toEqual({
      ok: true,
      input: {
        aiUseCategories: ["code-generation", "other"],
        aiEstimatedPercent: 82,
        aiGeneratedDescription: "Generated test scaffolding.",
      },
    });
  });

  test("does not infer an exclusivity rule between the listed AI categories", () => {
    expect(checkProjectRecordInput({ aiUseCategories: ["no-ai", "code-generation"] })).toEqual({
      ok: true,
      input: { aiUseCategories: ["no-ai", "code-generation"] },
    });
  });

  test("normalizes blank declaration fields without requiring a response", () => {
    expect(checkProjectRecordInput({
      aiUseCategories: [],
      aiEstimatedPercent: "",
      aiGeneratedDescription: "  ",
    })).toEqual({
      ok: true,
      input: { aiUseCategories: [], aiEstimatedPercent: null, aiGeneratedDescription: null },
    });
  });

  test("rejects unknown categories and estimates outside the percentage range", () => {
    expect(checkProjectRecordInput({ aiUseCategories: ["magic"] })).toMatchObject({ ok: false, field: "aiUseCategories" });
    for (const value of ["-1", "101", "20.5", "NaN", "1e2", "0x10", "5.", "+5", "Infinity", "-0"]) {
      expect(checkProjectRecordInput({ aiEstimatedPercent: value })).toMatchObject({ ok: false, field: "aiEstimatedPercent" });
    }
  });

  test("accepts a whole-number estimate as text, trimmed, and treats an absent estimate as blank", () => {
    expect(checkProjectRecordInput({ aiEstimatedPercent: " 7 " })).toEqual({ ok: true, input: { aiEstimatedPercent: 7 } });
    expect(checkProjectRecordInput({ aiEstimatedPercent: "100" })).toEqual({ ok: true, input: { aiEstimatedPercent: 100 } });
    expect(checkProjectRecordInput({ aiEstimatedPercent: null })).toEqual({ ok: true, input: { aiEstimatedPercent: null } });
  });

  test("caps each free-text record field, with the limit included", () => {
    expect(checkProjectRecordInput({ capabilityStatement: "x".repeat(CAPABILITY_STATEMENT_MAX) })).toMatchObject({ ok: true });
    expect(checkProjectRecordInput({ capabilityStatement: "x".repeat(CAPABILITY_STATEMENT_MAX + 1) })).toMatchObject({ ok: false, field: "capabilityStatement" });
    expect(checkProjectRecordInput({ openSourceLicense: "x".repeat(OPEN_SOURCE_LICENSE_MAX + 1) })).toMatchObject({ ok: false, field: "openSourceLicense" });
    expect(checkProjectRecordInput({ aiGeneratedDescription: "x".repeat(AI_DESCRIPTION_MAX + 1) })).toMatchObject({ ok: false, field: "aiGeneratedDescription" });
  });
});
