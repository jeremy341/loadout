import "@/reviewer-dash/app/_ui/stacked-table.css";
import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { databaseConfigured, db } from "@/lib/platform/db";
import { BONUS_MAX, PAY_MAX, PERK_TEXT_MAX, RATE_KEYS, RATE_LABELS, payText } from "@/lib/platform/pay-settings";
import { loadPaySettings, payableByReviewer } from "@/lib/platform/pay-settings-data";
import { perkProgress } from "@/lib/reviewer/desk/records-perks";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Card, CardHeader, Details, EmptyRow, Field, Input, Table } from "@/reviewer-dash/app/_ui/ui";
import { DeskFlash, DeskForm } from "../../fulfillment/DeskForm";
import "../../fulfillment/desk.css";
import { payOut, savePay } from "./actions";
import { OreForm } from "./OreForm";

export const metadata = { title: "Pay and perks" };
export const dynamic = "force-dynamic";

const DESCRIPTION = "What reviewers are paid, the bonus, the perks, and Ore you give by hand.";
const SPARE_PERK_ROWS = 2;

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
        <ReviewSettingsHeader active="pay" description={DESCRIPTION} />
        <NotAvailableYet>Reviewer pay needs a database.</NotAvailableYet>
      </div>
    );
  }
  const [settings, rows] = await Promise.all([loadPaySettings(), reviewerRows()]);
  const milestones = settings.perks.map((p, i) => ({ id: `perk-${i + 1}`, reviews: p.reviews, label: p.perk || `Milestone ${i + 1}`, perk: p.perk }));
  const perkRows = [...settings.perks, ...Array.from({ length: SPARE_PERK_ROWS }, () => null)];

  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="pay" description={DESCRIPTION} />

      <Card>
        <CardHeader title="Pay and bonus" icon="payment" />
        <p className="hc-caption mb-4 text-sm">{payText(settings, new Date())} A first-pass approval&apos;s pay waits for the final verdict.</p>
        <DeskForm action={savePay} submit="Save pay" pending="Saving...">
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {RATE_KEYS.map((key) => (
              <Field key={key} label={RATE_LABELS[key]}>
                <Input name={key} type="number" min={0} max={PAY_MAX} step={1} required defaultValue={settings[key]} />
              </Field>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bonus percent" hint="100 is no bonus. 200 doubles pay.">
              <Input name="bonusPercent" type="number" min={100} max={BONUS_MAX} step={1} required defaultValue={settings.bonusPercent} />
            </Field>
            <Field label="Bonus ends" hint="Last day of the bonus. Empty runs until you set 100.">
              <Input name="bonusEndsAt" type="date" defaultValue={settings.bonusEndsAt?.slice(0, 10) ?? ""} />
            </Field>
          </div>
          <Details summary="Milestone perks">
            <p className="hc-caption mb-3 text-sm">Reviews needed, and what the perk is. Clear a count to remove that row.</p>
            <div className="flex flex-col gap-2">
              {perkRows.map((p, i) => (
                <div key={i} className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                  <Input name="perkReviews" type="number" min={1} step={1} defaultValue={p?.reviews ?? ""} aria-label={`Reviews for perk ${i + 1}`} placeholder="Reviews" />
                  <Input name="perkText" maxLength={PERK_TEXT_MAX} defaultValue={p?.perk ?? ""} aria-label={`Perk ${i + 1}`} placeholder="Perk, not set yet" />
                </div>
              ))}
            </div>
          </Details>
        </DeskForm>
      </Card>

      <DeskFlash>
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
                  <td className="hc-mono" data-label="Waiting">{row.waiting} Ore</td>
                  <td className="hc-mono" data-label="Due">{row.ore} Ore</td>
                  <td>
                    {row.ore > 0 && (
                      <DeskForm action={payOut} submit={`Pay ${row.ore} Ore`} pending="Paying..." variant="outline" confirm={`Put ${row.ore} Ore on ${row.name}'s balance?`}>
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
  );
}
