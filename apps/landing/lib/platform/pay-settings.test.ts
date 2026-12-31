import { describe, expect, test } from "bun:test";
import { BONUS_MAX, DEFAULT_PAY, PAY_MAX, PERK_TEXT_MAX, RATE_KEYS, bonusOn, checkPaySettings, payFor, payText, type PaySettings } from "./pay-settings";

const NOW = new Date("2026-12-26T12:00:00Z");
const input = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  t1Approve: "3", t1Changes: "1", t2Approve: "4", t2Changes: "2", t2Ban: "5", bonusPercent: "100", bonusEndsAt: null, perks: [], ...over,
});
const settings = (over: Partial<PaySettings> = {}): PaySettings => ({ ...DEFAULT_PAY, t1Approve: 3, t1Changes: 1, t2Approve: 4, t2Changes: 2, t2Ban: 5, ...over });

describe("checkPaySettings", () => {
  test("reads form strings into whole numbers", () => {
    expect(checkPaySettings(input())).toEqual({ ok: true, value: settings({ perks: [] }) });
  });

  test("takes 0 and the maximum, and refuses anything else, for every rate", () => {
    for (const key of RATE_KEYS) {
      expect(checkPaySettings(input({ [key]: "0" })).ok).toBe(true);
      expect(checkPaySettings(input({ [key]: String(PAY_MAX) })).ok).toBe(true);
      for (const bad of ["", " ", "-1", "1.55", "x", String(PAY_MAX + 1), undefined]) expect(checkPaySettings(input({ [key]: bad })).ok).toBe(false);
    }
  });

  test("bonus is from 100 to the maximum and its end must be a date", () => {
    expect(checkPaySettings(input({ bonusPercent: "99" })).ok).toBe(false);
    expect(checkPaySettings(input({ bonusPercent: String(BONUS_MAX + 1) })).ok).toBe(false);
    expect(checkPaySettings(input({ bonusEndsAt: "soon" })).ok).toBe(false);
    const checked = checkPaySettings(input({ bonusPercent: String(BONUS_MAX), bonusEndsAt: "2026-12-31T23:59:59Z" }));
    expect(checked.ok && checked.value.bonusEndsAt).toBe("2026-12-31T23:59:59.000Z");
  });

  test("perks are trimmed and sorted by review count", () => {
    const checked = checkPaySettings(input({ perks: [{ reviews: "50", perk: " Hoodie " }, { reviews: "10", perk: "" }] }));
    expect(checked.ok && checked.value.perks).toEqual([{ reviews: 10, perk: "" }, { reviews: 50, perk: "Hoodie" }]);
  });

  test("refuses a bad perk list", () => {
    for (const perks of [undefined, "x", [null], [{ reviews: "0", perk: "" }], [{ reviews: "1", perk: "x".repeat(PERK_TEXT_MAX + 1) }]]) {
      expect(checkPaySettings(input({ perks })).ok).toBe(false);
    }
  });

  test("a rate takes one decimal", () => {
    const checked = checkPaySettings(input({ t1Changes: "0.5", t2Approve: "1.2" }));
    expect(checked.ok && [checked.value.t1Changes, checked.value.t2Approve]).toEqual([0.5, 1.2]);
  });

  test("the defaults are themselves valid", () => {
    expect(checkPaySettings({ ...DEFAULT_PAY })).toEqual({ ok: true, value: DEFAULT_PAY });
  });
});

describe("bonus and pay", () => {
  test("a bonus is on only above 100 and before it ends", () => {
    expect(bonusOn(settings(), NOW)).toBe(false);
    expect(bonusOn(settings({ bonusPercent: 150 }), NOW)).toBe(true);
    expect(bonusOn(settings({ bonusPercent: 150, bonusEndsAt: "2026-12-27T00:00:00.000Z" }), NOW)).toBe(true);
    expect(bonusOn(settings({ bonusPercent: 150, bonusEndsAt: NOW.toISOString() }), NOW)).toBe(false);
    expect(bonusOn(settings({ bonusEndsAt: "2027-01-01T00:00:00.000Z" }), NOW)).toBe(false);
  });

  test("each verdict and pass has its own rate", () => {
    const pay = settings();
    expect(payFor(pay, "first-pass-approve", "first-pass", NOW)).toBe(3);
    expect(payFor(pay, "needs-changes", "first-pass", NOW)).toBe(1);
    expect(payFor(pay, "approve", "final", NOW)).toBe(4);
    expect(payFor(pay, "needs-changes", "final", NOW)).toBe(2);
    expect(payFor(pay, "ban", "final", NOW)).toBe(5);
  });

  test("the bonus multiplies and rounds to a tenth of an Ore, and stops when it ends", () => {
    const on = settings({ bonusPercent: 150 });
    expect(payFor(on, "first-pass-approve", "first-pass", NOW)).toBe(4.5);
    expect(payFor(on, "needs-changes", "first-pass", NOW)).toBe(1.5);
    expect(payFor(settings({ bonusPercent: 150, t1Changes: 0.5 }), "needs-changes", "first-pass", NOW)).toBe(0.8);
    expect(payFor(settings({ bonusPercent: 200, bonusEndsAt: "2026-12-01T00:00:00.000Z" }), "approve", "final", NOW)).toBe(4);
  });

  test("payText states the rates and the bonus only while it is on", () => {
    expect(payText(settings(), NOW)).toBe("First pass (T1): 3 Ore for an approval, 1 for changes. Final pass (T2): 4 Ore for an approval, 2 for changes, 5 for a confirmed ban.");
    expect(payText(settings({ bonusPercent: 150 }), NOW)).toEndWith(" A +50% bonus is on.");
    expect(payText(settings({ bonusPercent: 200, bonusEndsAt: "2026-12-31T23:59:59.000Z" }), NOW)).toEndWith(" A +100% bonus is on until 2026-12-31.");
    expect(payText(settings({ bonusPercent: 200, bonusEndsAt: "2026-12-01T00:00:00.000Z" }), NOW)).not.toContain("bonus");
  });
});
