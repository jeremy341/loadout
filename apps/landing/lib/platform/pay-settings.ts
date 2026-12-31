// Reviewer pay as the owners set it: what each verdict earns at the first pass (T1) and the final pass (T2), a bonus that
// multiplies it for a while, and the milestone perks. This file is the pure part; storage is pay-settings-data.ts.

export type PayKind = "first-pass-approve" | "approve" | "needs-changes" | "ban";
export type PayStage = "first-pass" | "final";
export type Perk = { reviews: number; perk: string };

export type PaySettings = {
  t1Approve: number;
  t1Changes: number;
  t2Approve: number;
  t2Changes: number;
  t2Ban: number;
  /** 100 is no bonus, 200 doubles every payment. */
  bonusPercent: number;
  /** When the bonus stops. null runs until an owner sets it back to 100. */
  bonusEndsAt: string | null;
  perks: Perk[];
  /** Off keeps verdict pay owed until an owner pays it, for while funds are being built up. */
  autoPay: boolean;
};

export const PAY_MAX = 1000;
export const BONUS_MAX = 300;
export const PERK_TEXT_MAX = 120;

// The rates the owner decided on 30 Dec 2026, used until an owner saves others. Above Pixl's, the final approval most of all. In Ore, to one decimal.
export const DEFAULT_PAY: PaySettings = {
  t1Approve: 1,
  t1Changes: 0.5,
  t2Approve: 2,
  t2Changes: 0.5,
  t2Ban: 1,
  bonusPercent: 100,
  bonusEndsAt: null,
  // Pixl's milestones. A perk whose text says "food grant" unlocks the Reviewer Food Grant in the shop (food-grant.ts).
  perks: [150, 200, 300, 400].map((reviews) => ({ reviews, perk: "$20 food grant" })),
  autoPay: true,
};

export const RATE_KEYS = ["t1Approve", "t1Changes", "t2Approve", "t2Changes", "t2Ban"] as const;
export type RateKey = (typeof RATE_KEYS)[number];

export const RATE_LABELS: Record<RateKey, string> = {
  t1Approve: "T1 approval",
  t1Changes: "T1 changes requested",
  t2Approve: "T2 approval",
  t2Changes: "T2 changes requested",
  t2Ban: "T2 confirmed ban",
};

const rateKey = (kind: PayKind, stage: PayStage): RateKey => {
  if (kind === "first-pass-approve") return "t1Approve";
  if (kind === "approve") return "t2Approve";
  if (kind === "ban") return "t2Ban";
  return stage === "first-pass" ? "t1Changes" : "t2Changes";
};

export function bonusOn(settings: PaySettings, now: Date): boolean {
  return settings.bonusPercent > 100 && (!settings.bonusEndsAt || new Date(settings.bonusEndsAt).getTime() > now.getTime());
}

// Ore for one verdict to one decimal, at the rate and bonus in force when it is given.
export function payFor(settings: PaySettings, kind: PayKind, stage: PayStage, now: Date): number {
  const base = settings[rateKey(kind, stage)];
  return bonusOn(settings, now) ? Math.round((base * 10 * settings.bonusPercent) / 100) / 10 : base;
}

export function payText(settings: PaySettings, now: Date): string {
  const bonus = bonusOn(settings, now)
    ? ` A +${settings.bonusPercent - 100}% bonus is on${settings.bonusEndsAt ? ` until ${settings.bonusEndsAt.slice(0, 10)}` : ""}.`
    : "";
  return `First pass (T1): ${settings.t1Approve} Ore for an approval, ${settings.t1Changes} for changes. Final pass (T2): ${settings.t2Approve} Ore for an approval, ${settings.t2Changes} for changes, ${settings.t2Ban} for a confirmed ban.${bonus}`;
}

const whole = (value: unknown, min: number, max: number): number | null => {
  const n = value === null || (typeof value === "string" && value.trim() === "") ? Number.NaN : Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

// A rate in Ore with at most one decimal.
const rateOf = (value: unknown): number | null => {
  const n = value === null || (typeof value === "string" && value.trim() === "") ? Number.NaN : Number(value);
  const tenths = Math.round(n * 10);
  return Math.abs(n * 10 - tenths) < 1e-9 && tenths >= 0 && tenths <= PAY_MAX * 10 ? tenths / 10 : null;
};

type Checked = { ok: true; value: PaySettings } | { ok: false; message: string };

function perkList(raw: unknown): Perk[] | null {
  if (!Array.isArray(raw)) return null;
  const perks: Perk[] = [];
  for (const item of raw) {
    const { reviews, perk } = (item ?? {}) as { reviews?: unknown; perk?: unknown };
    const count = whole(reviews, 1, 100_000);
    const text = typeof perk === "string" ? perk.trim() : "";
    if (count === null || text.length > PERK_TEXT_MAX) return null;
    perks.push({ reviews: count, perk: text });
  }
  return perks.sort((a, b) => a.reviews - b.reviews);
}

export function checkPaySettings(input: Record<string, unknown>): Checked {
  const value: PaySettings = { ...DEFAULT_PAY };
  for (const key of RATE_KEYS) {
    const rate = rateOf(input[key]);
    if (rate === null) return { ok: false, message: `${RATE_LABELS[key]} must be from 0 to ${PAY_MAX} Ore, with at most one decimal.` };
    value[key] = rate;
  }
  const bonus = whole(input.bonusPercent, 100, BONUS_MAX);
  if (bonus === null) return { ok: false, message: `The bonus is a whole percent from 0 (none) to ${BONUS_MAX - 100}.` };
  const ends = typeof input.bonusEndsAt === "string" && input.bonusEndsAt ? new Date(input.bonusEndsAt) : null;
  if (ends && Number.isNaN(ends.getTime())) return { ok: false, message: "Give the bonus end as a date." };
  const perks = perkList(input.perks);
  if (!perks) return { ok: false, message: `Each perk needs a review count of at least 1 and text up to ${PERK_TEXT_MAX} characters.` };
  return { ok: true, value: { ...value, bonusPercent: bonus, bonusEndsAt: ends ? ends.toISOString() : null, perks, autoPay: input.autoPay !== false } };
}
