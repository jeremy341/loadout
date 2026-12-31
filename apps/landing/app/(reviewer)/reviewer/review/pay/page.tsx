import { Fragment } from "react";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { databaseConfigured, db } from "@/lib/platform/db";
import { formatOre } from "@/lib/platform/ledger";
import { BONUS_MAX, PAY_MAX, PERK_TEXT_MAX, RATE_LABELS, type RateKey } from "@/lib/platform/pay-settings";
import { loadPaySettings, payableByReviewer } from "@/lib/platform/pay-settings-data";
import { perkProgress } from "@/lib/reviewer/desk/records-perks";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Card, CardHeader, Details, EmptyRow, Field, Input, PageHeader, Table } from "@/reviewer-dash/app/_ui/ui";
import { DeskFlash, DeskForm } from "../../fulfillment/DeskForm";
import "../../fulfillment/desk.css";
import { payEveryone, payOut, savePay, switchAutoPay } from "./actions";
import { OreForm } from "./OreForm";

export const metadata = { title: "Pay and perks" };
export const dynamic = "force-dynamic";

const DESCRIPTION = "What reviewers are paid, the bonus, the perks, and Ore you give by hand.";
const SPARE_PERK_ROWS = 2;
const RATE_ROWS: { label: string; keys: (RateKey | null)[] }[] = [
  { label: "Approval", keys: ["t1Approve", "t2Approve"] },
  { label: "Changes requested", keys: ["t1Changes", "t2Changes"] },
  { label: "Confirmed ban", keys: [null, "t2Ban"] },
];

async function reviewerRows() {
  const [due, counts] = await Promise.all([
    payableByReviewer(),
    db().reviewPayout.groupBy({ by: ["reviewerId"], where: { status: { not: "cancelled" } }, _count: { _all: true } }),
  ]);
  const people = await db().person.findMany({ where: { id: { in: counts.map((row) => row.reviewerId) } }, select: { id: true, displayName: true } });
  return counts
    .map((row) => {
      const owed = due.find((entry) => entry.reviewerId === row.reviewerId);
      return { id: row.reviewerId, name: people.find((p) => p.id === row.reviewerId)?.displayName ?? row.reviewerId, reviews: row._count._all, ore: owed?.ore ?? 0, waiting: owed?.waiting ?? 0 };
    })
    .sort((a, b) => b.ore - a.ore || b.reviews - a.reviews);
}

export default async function ReviewPayPage() {
  await requirePage("owner");
  if (!databaseConfigured()) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Reviewer pay" description={DESCRIPTION} />
        <NotAvailableYet>Reviewer pay needs a database.</NotAvailableYet>
      </div>
    );
  }
  const [settings, rows] = await Promise.all([loadPaySettings(), reviewerRows()]);
  const totalDue = rows.reduce((sum, row) => sum + Math.round(row.ore * 10), 0) / 10;
  const milestones = settings.perks.map((p, i) => ({ id: `perk-${i + 1}`, reviews: p.reviews, label: p.perk || `Milestone ${i + 1}`, perk: p.perk }));
  const perkRows = [...settings.perks, ...Array.from({ length: SPARE_PERK_ROWS }, () => null)];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Reviewer pay" description={DESCRIPTION} />

      <div className="grid items-start gap-6 lg:grid-cols-[23rem_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Pay and bonus" icon="payment" />
        <DeskForm action={savePay} submit="Save pay" pending="Saving...">
          <div className="grid grid-cols-[minmax(0,1fr)_5rem_5rem] items-center gap-x-3 gap-y-2 text-sm">
            <span className="hc-caption">Ore per verdict</span>
            <span className="hc-caption">First (T1)</span>
            <span className="hc-caption">Final (T2)</span>
            {RATE_ROWS.map((row) => (
              <Fragment key={row.label}>
                <span>{row.label}</span>
                {row.keys.map((key, i) =>
                  key ? (
                    <Input key={key} name={key} type="number" min={0} max={PAY_MAX} step={0.1} required defaultValue={settings[key]} aria-label={RATE_LABELS[key]} />
                  ) : (
                    <span key={i} className="hc-caption" aria-hidden="true">–</span>
                  ),
                )}
              </Fragment>
            ))}
          </div>
          <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3">
            <Field label="Bonus %">
              <Input name="bonusExtra" type="number" min={0} max={BONUS_MAX - 100} step={1} required defaultValue={settings.bonusPercent - 100} />
            </Field>
            <Field label="Bonus ends">
              <Input name="bonusEndsAt" type="date" defaultValue={settings.bonusEndsAt?.slice(0, 10) ?? ""} />
            </Field>
          </div>
          <p className="hc-caption text-sm">Ore to one decimal. 100% doubles pay. First-pass pay lands at the final verdict.</p>
          <Details summary="Milestone perks">
            <p className="hc-caption mb-3 text-sm">Reviews needed, and what the perk is. A perk that says “food grant” lets the reviewer buy one Reviewer Food Grant in the shop. Clear a count to remove that row.</p>
            <div className="flex flex-col gap-2">
              {perkRows.map((p, i) => (
                <div key={i} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
                  <Input name="perkReviews" type="number" min={1} step={1} defaultValue={p?.reviews ?? ""} aria-label={`Reviews for perk ${i + 1}`} placeholder="Reviews" />
                  <Input name="perkText" maxLength={PERK_TEXT_MAX} defaultValue={p?.perk ?? ""} aria-label={`Perk ${i + 1}`} placeholder="Perk, not set yet" />
                </div>
              ))}
            </div>
          </Details>
        </DeskForm>
      </Card>

      <div className="flex min-w-0 flex-col gap-6">
      <DeskFlash>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold">Automatic payouts: {settings.autoPay ? "on" : "off"}</p>
            <p className="hc-caption text-sm">{settings.autoPay ? "Pay lands on balances with each verdict." : "Pay builds up as owed until you pay it."}</p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <DeskForm action={switchAutoPay} submit={settings.autoPay ? "Turn off" : "Turn on"} pending="Saving..." variant="outline">
              <input type="hidden" name="autoPay" value={settings.autoPay ? "off" : "on"} />
            </DeskForm>
            {totalDue > 0 && (
              <DeskForm action={payEveryone} submit={`Pay all ${formatOre(totalDue)}`} pending="Paying..." confirm={`Put ${formatOre(totalDue)} on reviewers' balances?`}>
                {null}
              </DeskForm>
            )}
          </div>
        </div>
      </Card>
      <Card padding="flush">
        <CardHeader title="Reviewers" icon="leaders" count={rows.length} />
        <div className="stk">
          <Table headers={["Reviewer", "Reviews", "Next perk", "Waiting", "Due", <span key="pay" className="sr-only">Pay</span>]}>
            {rows.length === 0 && <EmptyRow colSpan={6} title="No verdicts yet." />}
            {rows.map((row) => {
              const next = perkProgress(row.reviews, milestones).next;
              return (
                <tr key={row.id}>
                  <td className="font-bold">{row.name}</td>
                  <td className="hc-mono" data-label="Reviews">{row.reviews}</td>
                  <td data-label="Next perk">{next ? `${next.label}, ${next.remaining} to go` : "All reached"}</td>
                  <td className="hc-mono" data-label="Waiting">{formatOre(row.waiting)}</td>
                  <td className="hc-mono" data-label="Due">{formatOre(row.ore)}</td>
                  <td>
                    {row.ore > 0 && (
                      <DeskForm action={payOut} submit={`Pay ${formatOre(row.ore)}`} pending="Paying..." variant="outline" confirm={`Put ${formatOre(row.ore)} on ${row.name}'s balance?`}>
                        <input type="hidden" name="reviewerId" value={row.id} />
                      </DeskForm>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        </div>
      </Card>
      </DeskFlash>

      <Details summary="Give or take back Ore">
        <OreForm />
      </Details>
      </div>
      </div>
    </div>
  );
}
