import { canSpend, checkLedgerEntry, type LedgerInput } from "./ledger";
import { requisitionOffer, requisitionReasonText, type RequisitionCounts } from "./requisitions";
import { LEVEL_CAP, levelForHours, TRACKS, type Track } from "./progress";
import { priceFor, REQUISITION_MIN_ORE, type ShopItem, type ShopPrice, type TrackHours } from "./shop";

export const CUSTOM_ORDERS_CLOSED_NOTICE = "Custom Orders open after the first run.";
export const CUSTOM_ORDERS_REQUIRED_LEVEL: number | null = null;

export const CUSTOM_ORDER_STATUSES = ["submitted", "changes_requested", "quoted", "accepted", "declined", "offer_declined", "cancelled"] as const;
export type CustomOrderStatus = (typeof CUSTOM_ORDER_STATUSES)[number];

export type CustomOrderAction = "submit" | "request_changes" | "issue_quote" | "staff_decline" | "resubmit" | "replace_quote" | "accept_quote" | "decline_quote" | "lapse_quote";

const TRANSITIONS: Readonly<Record<string, Partial<Record<CustomOrderAction, CustomOrderStatus>>>> = {
  new: { submit: "submitted" },
  submitted: { request_changes: "changes_requested", issue_quote: "quoted", staff_decline: "declined" },
  changes_requested: { resubmit: "submitted", staff_decline: "declined" },
  quoted: { replace_quote: "quoted", accept_quote: "accepted", decline_quote: "offer_declined", staff_decline: "declined", lapse_quote: "changes_requested" },
};

export function transitionCustomOrder(current: CustomOrderStatus | null, action: CustomOrderAction):
  | { ok: true; status: CustomOrderStatus }
  | { ok: false; code: "illegal_transition"; message: string } {
  const next = TRANSITIONS[current ?? "new"]?.[action];
  return next ? { ok: true, status: next } : { ok: false, code: "illegal_transition", message: "That Custom Order cannot move to that status." };
}

export function customOrdersEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.LOADOUT_CUSTOM_ORDERS_ENABLED === "on";
}

export type Eligibility = { eligible: boolean; provisional: boolean; code?: "approved_project_required" | "flagship_required" | "required_level" | "invalid_required_level" };

// The short reference people see for a Custom Order, as CO-XXXXXX in alerts and payouts.
export const customOrderShortId = (id: string): string => id.slice(-6).toUpperCase();

export function requestEligibility(input: { approvedProjectCount: number; approvedFlagshipCount: number; trackHours: TrackHours; requiredLevel?: number | null }): Eligibility {
  if (!Number.isInteger(input.approvedProjectCount) || input.approvedProjectCount < 1) return { eligible: false, provisional: false, code: "approved_project_required" };
  // Only a builder with an approved Flagship may ask (owner decision, 26 Dec 2026).
  if (!Number.isInteger(input.approvedFlagshipCount) || input.approvedFlagshipCount < 1) return { eligible: false, provisional: false, code: "flagship_required" };
  const requiredLevel = input.requiredLevel === undefined ? CUSTOM_ORDERS_REQUIRED_LEVEL : input.requiredLevel;
  if (requiredLevel === null) return { eligible: true, provisional: true };
  if (!Number.isInteger(requiredLevel) || requiredLevel < 1 || requiredLevel > LEVEL_CAP) return { eligible: false, provisional: true, code: "invalid_required_level" };
  const met = TRACKS.some((track) => levelForHours(input.trackHours[track]) >= requiredLevel);
  return met ? { eligible: true, provisional: false } : { eligible: false, provisional: false, code: "required_level" };
}

export function canSubmitCustomOrder(input: { enabled: boolean; eligibility: Eligibility }): { ok: true; provisional: boolean } | { ok: false; code: string; message: string } {
  if (!input.enabled) return { ok: false, code: "feature_off", message: CUSTOM_ORDERS_CLOSED_NOTICE };
  if (input.eligibility.eligible) return { ok: true, provisional: input.eligibility.provisional };
  const message = input.eligibility.code === "approved_project_required"
    ? "You need at least one approved project before requesting a Custom Order."
    : input.eligibility.code === "flagship_required"
      ? "Custom Orders are for builders with an approved Flagship project."
      : "You do not meet the currently configured Custom Order level requirement.";
  return { ok: false, code: input.eligibility.code ?? "ineligible", message };
}

export type CustomOrderRequest = {
  itemName: string;
  supplierUrl: string;
  specifications: string;
  technicalUse: string;
  projectUrl: string | null;
  country: string;
};

export type RequestCheck = { ok: true; value: CustomOrderRequest } | { ok: false; field: string; message: string };

function normalizedText(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim() : "";
}

function requiredText(raw: unknown, field: string, max: number): { value: string } | { field: string; message: string } {
  const value = normalizedText(raw);
  if (!value) return { field, message: "This field is required." };
  if (Array.from(value).length > max) return { field, message: `Keep this field under ${max} characters.` };
  return { value };
}

function safeHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname !== "" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function optionalProjectUrl(raw: unknown): { value: string | null } | { field: string; message: string } {
  const value = normalizedText(raw);
  if (!value) return { value: null };
  const internalProjectPath = /^\/dashboard\/projects\/[A-Za-z0-9_-]+$/.test(value);
  if (Array.from(value).length > 2000 || (!internalProjectPath && !safeHttpsUrl(value))) return { field: "projectUrl", message: "Use a LOADOUT project link or an HTTPS link." };
  return { value };
}

export function checkCustomOrderRequest(raw: Record<string, unknown>): RequestCheck {
  const itemName = requiredText(raw.itemName, "itemName", 160);
  if ("field" in itemName) return { ok: false, ...itemName };
  const supplierUrl = requiredText(raw.supplierUrl, "supplierUrl", 2000);
  if ("field" in supplierUrl) return { ok: false, ...supplierUrl };
  if (!safeHttpsUrl(supplierUrl.value)) return { ok: false, field: "supplierUrl", message: "Use an HTTPS supplier link without a username or password." };
  const specifications = requiredText(raw.specifications, "specifications", 2000);
  if ("field" in specifications) return { ok: false, ...specifications };
  const technicalUse = requiredText(raw.technicalUse, "technicalUse", 3000);
  if ("field" in technicalUse) return { ok: false, ...technicalUse };
  const projectUrl = optionalProjectUrl(raw.projectUrl);
  if ("field" in projectUrl) return { ok: false, ...projectUrl };
  const country = requiredText(raw.country, "country", 100);
  if ("field" in country) return { ok: false, ...country };
  return { ok: true, value: { itemName: itemName.value, supplierUrl: supplierUrl.value, specifications: specifications.value, technicalUse: technicalUse.value, projectUrl: projectUrl.value, country: country.value } };
}

export type CustomOrderQuoteInput = {
  exactItem: string;
  baseOre: number;
  tracks: readonly Track[];
  discountNote: string;
  requisitionEligible: boolean;
  requisitionNote: string;
  deliveryTerms: string;
};

export type QuoteCheck = { ok: true; value: CustomOrderQuoteInput } | { ok: false; field: string; message: string };

function quoteTracks(raw: unknown): Track[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((track) => !TRACKS.includes(track as Track))) return null;
  return [...new Set(raw as Track[])];
}

function quoteOre(raw: unknown): number | null {
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}

function checkedNote(raw: unknown, field: string, max: number, min = 3): { value: string } | { field: string; message: string } {
  const result = requiredText(raw, field, max);
  if ("field" in result) return result;
  if (Array.from(result.value).length < min) return { field, message: `Add at least ${min} characters of detail.` };
  return result;
}

function checkedEligibility(raw: unknown): boolean | null {
  if (raw === true || raw === "on" || raw === "true") return true;
  if (raw === false || raw === undefined || raw === null || raw === "" || raw === "false") return false;
  return null;
}

export function checkCustomOrderQuote(raw: Record<string, unknown>): QuoteCheck {
  const exactItem = requiredText(raw.exactItem, "exactItem", 200);
  if ("field" in exactItem) return { ok: false, ...exactItem };
  const baseOre = quoteOre(raw.baseOre);
  if (baseOre === null) return { ok: false, field: "baseOre", message: "Enter the base Ore price." };
  const tracks = quoteTracks(raw.tracks);
  if (!tracks) return { ok: false, field: "tracks", message: "Choose only LOADOUT tracks." };
  const discountNote = checkedNote(raw.discountNote, "discountNote", 500, 10);
  if ("field" in discountNote) return { ok: false, ...discountNote };
  const requisitionEligible = checkedEligibility(raw.requisitionEligible);
  if (requisitionEligible === null) return { ok: false, field: "requisitionEligible", message: "Choose whether a Requisition can apply." };
  const requisitionNote = checkedNote(raw.requisitionNote, "requisitionNote", 500, 10);
  if ("field" in requisitionNote) return { ok: false, ...requisitionNote };
  if (requisitionEligible && (baseOre < REQUISITION_MIN_ORE || tracks.length === 0)) {
    return { ok: false, field: "requisitionEligible", message: `A Field Requisition needs a matching track and a base price of at least ${REQUISITION_MIN_ORE} Ore.` };
  }
  const deliveryTerms = checkedNote(raw.deliveryTerms, "deliveryTerms", 1500, 10);
  if ("field" in deliveryTerms) return { ok: false, ...deliveryTerms };
  return { ok: true, value: { exactItem: exactItem.value, baseOre, tracks, discountNote: discountNote.value, requisitionEligible, requisitionNote: requisitionNote.value, deliveryTerms: deliveryTerms.value } };
}

export type CustomQuotePrice = {
  baseOre: number;
  tracks: readonly Track[];
  discountPercent: number;
  priceWithoutRequisitionOre: number;
  requisitionEligible: boolean;
  priceWithRequisitionOre: number;
};

export type QuotePriceResult = { ok: true } & CustomQuotePrice | { ok: false; code: "invalid_quote"; message: string };

const anyRequisition: RequisitionCounts = { Tools: 1, Systems: 1, Compute: 1, Hardware: 1 };
const noRequisitions: RequisitionCounts = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };

function itemForQuote(baseOre: number, tracks: readonly Track[]): ShopItem {
  return { id: "custom-order", name: "Custom Order", kind: "Custom", blurb: "", tracks, baseOre, photo: "", width: 1, height: 1 };
}

// salePercent is the shop-wide sale running when the quote is issued: the quote keeps that price, as it keeps the level discount.
export function calculateCustomQuote(input: { baseOre: number; tracks: readonly Track[]; approvedHours: TrackHours; requisitionEligible: boolean; salePercent?: number }): QuotePriceResult {
  if (!Number.isSafeInteger(input.baseOre) || input.baseOre < 1 || input.baseOre > 2_147_483_647 || input.tracks.some((track) => !TRACKS.includes(track))) {
    return { ok: false, code: "invalid_quote", message: "The quote needs a valid staff-entered base price and track list." };
  }
  const item = itemForQuote(input.baseOre, input.tracks);
  const price = priceFor(item, input.approvedHours, input.salePercent ?? 0);
  const offer = requisitionOffer(item, price, anyRequisition);
  const eligible = input.requisitionEligible && offer.eligible;
  return {
    ok: true,
    baseOre: input.baseOre,
    tracks: [...input.tracks],
    discountPercent: price.percent,
    priceWithoutRequisitionOre: price.final,
    requisitionEligible: eligible,
    priceWithRequisitionOre: eligible ? offer.priceWith : price.final,
  };
}

export type CustomOrderQuoteSnapshot = CustomQuotePrice & { id: string; version: number; exactItem: string };
export type OrderAcceptance = { quoteId: string; totalOre: number; requisitionTrack: Track | null };
export type AcceptableCustomOrder = {
  id: string;
  personId: string;
  status: CustomOrderStatus;
  currentQuoteId: string | null;
  currentQuote: CustomOrderQuoteSnapshot | null;
  acceptance: OrderAcceptance | null;
};

export type AcceptanceResult =
  | { ok: true; totalOre: number; requisitionTrack: Track | null; alreadyAccepted: boolean }
  | { ok: false; code: "not_found" | "illegal_transition" | "stale_quote" | "requisition_unavailable" | "insufficient_ore" | "ledger_invalid"; message: string };

export type AcceptCustomOrderTx = {
  loadOrderForUpdate(orderId: string): Promise<AcceptableCustomOrder | null>;
  confirmedOre(personId: string): Promise<number>;
  availableRequisitions(personId: string): Promise<RequisitionCounts>;
  moveToAccepted(orderId: string, quoteId: string): Promise<boolean>;
  createAcceptance(input: { orderId: string; personId: string; quoteId: string; totalOre: number; requisitionTrack: Track | null }): Promise<void>;
  recordRequisitionUse(personId: string, track: Track, savedOre: number): Promise<void>;
  appendLedger(personId: string, entry: LedgerInput): Promise<void>;
  createEvent(input: { orderId: string; fromStatus: CustomOrderStatus; toStatus: CustomOrderStatus; quoteVersion: number; note: string }): Promise<void>;
  recordAudit(input: { actorId: string; orderId: string; reason: string; before: { status: string; quoteId: string }; after: { status: string; quoteId: string; totalOre: number; requisitionTrack: Track | null } }): Promise<void>;
};

export async function acceptCustomOrderQuote(
  tx: AcceptCustomOrderTx,
  input: { orderId: string; personId: string; quoteId: string; useRequisition: boolean },
): Promise<AcceptanceResult> {
  const order = await tx.loadOrderForUpdate(input.orderId);
  if (!order || order.personId !== input.personId) return { ok: false, code: "not_found", message: "That Custom Order does not exist." };
  if (order.status === "accepted" && order.acceptance?.quoteId === input.quoteId) {
    return { ok: true, totalOre: order.acceptance.totalOre, requisitionTrack: order.acceptance.requisitionTrack, alreadyAccepted: true };
  }
  if (order.status !== "quoted") return { ok: false, code: "illegal_transition", message: "This Custom Order is not waiting for a quote response." };
  const quote = order.currentQuote;
  if (!quote || order.currentQuoteId !== input.quoteId || quote.id !== input.quoteId) {
    return { ok: false, code: "stale_quote", message: "This quote changed. Review the latest quote before responding." };
  }

  const available = input.useRequisition ? await tx.availableRequisitions(input.personId) : noRequisitions;
  const price = selectedCustomQuotePrice(quote, input.useRequisition, available);
  if (!price.ok) return price;
  const balance = await tx.confirmedOre(input.personId);
  if (!canSpend(balance, price.totalOre)) return { ok: false, code: "insufficient_ore", message: "You need enough confirmed Ore to accept this quote." };
  const transition = transitionCustomOrder(order.status, "accept_quote");
  if (!transition.ok) return transition;
  const reason = `Accepted quote version ${quote.version} for ${price.totalOre} Ore.`;
  const ledger = checkLedgerEntry({ amountOre: -price.totalOre, status: "confirmed", kind: "shop_purchase", reason: `Custom Order ${order.id}` });
  if (!ledger.ok) return { ok: false, code: "ledger_invalid", message: ledger.message };
  if (!(await tx.moveToAccepted(order.id, quote.id))) return { ok: false, code: "stale_quote", message: "This quote changed. Review the latest quote before responding." };

  await tx.createAcceptance({ orderId: order.id, personId: order.personId, quoteId: quote.id, totalOre: price.totalOre, requisitionTrack: price.requisitionTrack });
  if (price.requisitionTrack) await tx.recordRequisitionUse(order.personId, price.requisitionTrack, quote.priceWithoutRequisitionOre - quote.priceWithRequisitionOre!);
  await tx.appendLedger(order.personId, ledger.entry);
  await tx.createEvent({ orderId: order.id, fromStatus: order.status, toStatus: transition.status, quoteVersion: quote.version, note: reason });
  await tx.recordAudit({
    actorId: input.personId,
    orderId: order.id,
    reason,
    before: { status: order.status, quoteId: quote.id },
    after: { status: transition.status, quoteId: quote.id, totalOre: price.totalOre, requisitionTrack: price.requisitionTrack },
  });
  return { ok: true, totalOre: price.totalOre, requisitionTrack: price.requisitionTrack, alreadyAccepted: false };
}

function selectedCustomQuotePrice(
  quote: CustomOrderQuoteSnapshot,
  useRequisition: boolean,
  available: RequisitionCounts,
): { ok: true; totalOre: number; requisitionTrack: Track | null } | { ok: false; code: "requisition_unavailable"; message: string } {
  if (!useRequisition) return { ok: true, totalOre: quote.priceWithoutRequisitionOre, requisitionTrack: null };
  if (!quote.requisitionEligible) return { ok: false, code: "requisition_unavailable", message: "This quote does not allow a Requisition." };
  const item = itemForQuote(quote.baseOre, quote.tracks);
  const price: ShopPrice = { base: quote.baseOre, track: null, percent: quote.discountPercent, sale: 0, final: quote.priceWithoutRequisitionOre };
  const offer = requisitionOffer(item, price, available);
  if (!offer.eligible || !offer.track) {
    return { ok: false, code: "requisition_unavailable", message: requisitionReasonText(offer.reason) ?? "No matching Requisition is available." };
  }
  return { ok: true, totalOre: quote.priceWithRequisitionOre, requisitionTrack: offer.track };
}
