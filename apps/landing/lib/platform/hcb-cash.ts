// Cash for the Budget page, read from the programme's HCB organisation (public API, no key). The same shape as Pixl's
// apps/internal-dashboard/lib/budgetCash.ts. Server only, read only. Not connected yet: while LOADOUT_HCB_ORG is unset nothing is
// requested and the page says "Not connected". A failed or incomplete read says "Unavailable"; a figure is never guessed.
import { unstable_cache } from "next/cache";

const API = "https://hcb.hackclub.com/api/v3/organizations";
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

export type CashTransaction = { id: string; amount_cents: number; memo: string; date: string; pending: boolean; tags: { label: string }[] };
export type CashLedger = {
  balanceCents: number;
  incomingCents: number;
  outgoingCents: number;
  pendingCents: number;
  /** Money in minus money out equals the balance. */
  reconciled: boolean;
  transactionCount: number;
  fetchedAt: string;
  spending: { label: string; cents: number }[];
};
export type Cash = { state: "not-connected" } | { state: "unavailable" } | { state: "ok"; ledger: CashLedger };

// Where a debit went, from its HCB tags and memo. Anything else is "Other expenses".
function spendingLabel(row: CashTransaction): string {
  const tags = row.tags.map((tag) => tag.label.toLowerCase());
  if (tags.includes("contractors")) return "Contractors";
  if (/^(Grant to|Topup of grant)/i.test(row.memo)) return "Grants and top-ups";
  if (tags.some((tag) => /fulfil+ment/.test(tag))) return "Fulfilment";
  if (/to (YSWS - Budget|Hack Club HQ)/i.test(row.memo)) return "Budget transfers";
  return "Other expenses";
}

export function summarizeCash(balanceCents: number, rows: readonly CashTransaction[], fetchedAt: string): CashLedger {
  const groups = new Map<string, number>();
  let incomingCents = 0;
  let outgoingCents = 0;
  let pendingCents = 0;
  for (const row of rows) {
    if (row.pending) pendingCents += row.amount_cents;
    if (row.amount_cents >= 0) {
      incomingCents += row.amount_cents;
      continue;
    }
    outgoingCents -= row.amount_cents;
    const label = spendingLabel(row);
    groups.set(label, (groups.get(label) ?? 0) - row.amount_cents);
  }
  const spending = [...groups].map(([label, cents]) => ({ label, cents })).sort((a, b) => b.cents - a.cents);
  return { balanceCents, incomingCents, outgoingCents, pendingCents, reconciled: incomingCents - outgoingCents === balanceCents, transactionCount: rows.length, fetchedAt, spending };
}

function isTransaction(value: unknown): value is CashTransaction {
  const row = value as Partial<CashTransaction> | null;
  return (
    typeof row?.id === "string" && Number.isSafeInteger(row.amount_cents) && typeof row.memo === "string" && typeof row.date === "string" &&
    typeof row.pending === "boolean" && Array.isArray(row.tags) && row.tags.every((tag) => typeof tag?.label === "string")
  );
}

// Throws unless the organisation is the one asked for, public, and every transaction on every page is complete and listed once.
export async function loadCash(slug: string, fetcher: typeof fetch = fetch): Promise<CashLedger> {
  const signal = AbortSignal.timeout(12_000);
  const read = async (url: string): Promise<unknown> => {
    const response = await fetcher(url, { cache: "no-store", signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("HCB is unavailable");
    return response.json();
  };
  const url = `${API}/${encodeURIComponent(slug)}`;
  const org = (await read(url)) as { slug?: string; transparent?: boolean; balances?: { balance_cents?: number } } | null;
  const balance = org?.balances?.balance_cents;
  if (org?.slug !== slug || org.transparent !== true || !Number.isSafeInteger(balance)) throw new Error("HCB balance is unavailable");
  const rows: CashTransaction[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await read(`${url}/transactions?per_page=${PAGE_SIZE}&page=${page}`);
    if (!Array.isArray(batch)) throw new Error("Invalid HCB ledger");
    for (const row of batch) {
      if (!isTransaction(row) || seen.has(row.id)) throw new Error("Incomplete HCB ledger");
      seen.add(row.id);
      rows.push(row);
    }
    if (batch.length < PAGE_SIZE) return summarizeCash(balance as number, rows, new Date().toISOString());
  }
  throw new Error("HCB ledger exceeds the page limit");
}

const cachedCash = unstable_cache((slug: string) => loadCash(slug), ["loadout-budget-hcb-v1"], { revalidate: 60 });

export async function getBudgetCash(slug: string | undefined = process.env.LOADOUT_HCB_ORG, load: (slug: string) => Promise<CashLedger> = cachedCash): Promise<Cash> {
  const org = slug?.trim();
  if (!org) return { state: "not-connected" };
  try {
    return { state: "ok", ledger: await load(org) };
  } catch {
    return { state: "unavailable" };
  }
}

// Cash in the bank less what may still be paid. Only from a ledger that reconciles and was read in the last five minutes; else null.
export function remainingCashCents(cash: Cash, owedCents: number, now: number = Date.now()): number | null {
  if (cash.state !== "ok" || !cash.ledger.reconciled || now - Date.parse(cash.ledger.fetchedAt) >= 5 * 60_000) return null;
  return cash.ledger.balanceCents - owedCents;
}
