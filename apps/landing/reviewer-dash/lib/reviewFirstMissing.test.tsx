import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import * as realNavigation from "next/navigation";
import type { ReviewField } from "@/lib/platform/review-fields";

const navigation = { ...realNavigation };

beforeAll(() => {
  mock.module("next/navigation", () => ({ ...navigation, useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
});

afterAll(() => {
  mock.module("next/navigation", () => navigation);
});

const tick = { id: "ran", label: "I ran it", kind: "checkbox", required: true, help: "", options: [] } as unknown as ReviewField;

async function missing(verdict: string, filled: Record<string, string>, over: { needsDeflationReason?: boolean; ageFlag?: boolean; reviewFields?: ReviewField[] } = {}) {
  const { firstMissingField } = await import("../app/_components/ReviewForm");
  return firstMissingField({
    verdict,
    value: (name) => filled[name] ?? "",
    checked: (name) => filled[name] === "1",
    needsDeflationReason: false,
    ageFlag: false,
    reviewFields: [],
    ...over,
  })?.name ?? null;
}

describe("the first field a verdict still needs", () => {
  const features = "An OAuth app with a queue.";

  test("an empty approval starts at the top of the form, and the note comes last", async () => {
    expect(await missing("approved", {}, { needsDeflationReason: true, ageFlag: true, reviewFields: [tick] })).toBe("field_ran");
    expect(await missing("approved", {})).toBe("technicalFeatures");
    expect(await missing("approved", { technicalFeatures: features, notes: features, note: "   " })).toBe("note");
  });

  test("an approval then goes down the form in the order it is laid out", async () => {
    const all = { needsDeflationReason: true, ageFlag: true, reviewFields: [tick] };
    const filled: Record<string, string> = {};
    const order: string[] = [];
    for (let name = await missing("approved", filled, all); name; name = await missing("approved", filled, all)) {
      order.push(name);
      filled[name] = name === "field_ran" ? "1" : features;
    }
    expect(order).toEqual(["field_ran", "technicalFeatures", "deflationReason", "ageJustification", "notes", "note"]);
  });

  test("sending a ship back or banning needs the note only", async () => {
    for (const verdict of ["needs_changes", "ban"]) {
      expect(await missing(verdict, {}, { ageFlag: true, reviewFields: [tick] })).toBe("note");
      expect(await missing(verdict, { note: "Fix the README." }, { ageFlag: true, reviewFields: [tick] })).toBeNull();
    }
  });
});

describe("the list of what Approve still needs", () => {
  test("names every missing field in form order, starting with the one a press would report", async () => {
    const { firstMissingField, missingFields } = await import("../app/_components/ReviewForm");
    const needs = { verdict: "approved", value: () => "", checked: () => false, needsDeflationReason: true, ageFlag: true, reviewFields: [tick] };
    const list = missingFields(needs);
    expect(list.map((m) => m.name)).toEqual(["field_ran", "technicalFeatures", "deflationReason", "ageJustification", "notes", "note"]);
    expect(firstMissingField(needs)).toEqual(list[0]!);
  });
});
