// A shop-wide sale: a percent off every item in the shop, set by an owner on the staff Shop page, with an optional end time in UTC.
// Pixl has sales too (per item, a percent and an end time); LOADOUT's is one sale for the whole shop. It adds to the builder's own
// discount (their level discount, and a Field Requisition where they use one), and the total is still capped at DISCOUNT_CAP_PERCENT,
// so a sale never makes an order cheaper than the cap allows (owner, 22 Dec 2026). The data side is shop-sale-data.ts.
//
// API:
//   ShopSale                                   the stored sale: a whole percent and an end time, or null for none
//   salePercentAt(sale, now)                   the percent running at now, or 0 when there is no sale or it has ended
//   checkSaleInput(form, now)                  the owner's form, checked: a whole percent from 1 to the cap and an end in the future
//   saleEndText(endsAt)                        "until 31 Dec 2026, 23:59 UTC", or "until an owner ends it"
import { DISCOUNT_CAP_PERCENT } from "./shop";

export type ShopSale = { percent: number; endsAt: Date | null };

export const SALE_MAX_PERCENT = DISCOUNT_CAP_PERCENT;

const wholePercent = (percent: number): number => (Number.isInteger(percent) ? Math.min(SALE_MAX_PERCENT, Math.max(0, percent)) : 0);
const hasEnded = (endsAt: Date | null, now: Date): boolean => endsAt !== null && endsAt.getTime() <= now.getTime();

export function salePercentAt(sale: ShopSale | null, now: Date): number {
  if (!sale) return 0;
  return hasEnded(sale.endsAt, now) ? 0 : wholePercent(sale.percent);
}

// The end comes from a datetime-local field read as UTC ("2026-12-31T23:59"), so an owner in any time zone sets the same moment
// builders see written as UTC. Empty means the sale runs until an owner ends it.
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

// The two fields of the owner's form, as typed.
export type SaleForm = { percent: string; endsAt: string };
type Check<T> = { ok: true; value: T } | { ok: false; message: string };

function salePercentFrom(form: SaleForm): Check<number> {
  const text = form.percent.trim();
  const percent = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  return percent >= 1 && percent <= SALE_MAX_PERCENT ? { ok: true, value: percent } : { ok: false, message: `Enter the sale as a whole percent, from 1 to ${SALE_MAX_PERCENT}.` };
}

// Date.UTC rolls an impossible date over (31 Feb becomes 3 Mar), so the parts must come back the same.
function utcMinute(text: string): Date | null {
  const parts = LOCAL.exec(text);
  if (!parts) return null;
  const date = new Date(Date.UTC(+parts[1], +parts[2] - 1, +parts[3], +parts[4], +parts[5]));
  return date.toISOString().slice(0, 16) === text ? date : null;
}

function saleEndFrom(form: SaleForm, now: Date): Check<Date | null> {
  const text = form.endsAt.trim();
  if (!text) return { ok: true, value: null };
  const endsAt = utcMinute(text);
  if (!endsAt) return { ok: false, message: "Enter the end as a date and time, or leave it empty." };
  return endsAt.getTime() > now.getTime() ? { ok: true, value: endsAt } : { ok: false, message: "Pick an end after now, in UTC." };
}

export function checkSaleInput(form: SaleForm, now: Date): { ok: true; sale: ShopSale } | { ok: false; message: string } {
  const percent = salePercentFrom(form);
  if (!percent.ok) return percent;
  const endsAt = saleEndFrom(form, now);
  if (!endsAt.ok) return endsAt;
  return { ok: true, sale: { percent: percent.value, endsAt: endsAt.value } };
}

const END = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });

export function saleEndText(endsAt: Date | null): string {
  return endsAt ? `until ${END.format(endsAt)} UTC` : "until an owner ends it";
}

// The value for the form's datetime-local field: the stored end in UTC, or "" for none.
export function saleEndField(endsAt: Date | null): string {
  return endsAt ? endsAt.toISOString().slice(0, 16) : "";
}
