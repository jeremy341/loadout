import type { Metadata } from "next";
import "@/app/_components/platform/expeditions.css";
import "@/app/_components/platform/orders-live.css";
import "@/app/_components/platform/referrals.css";
import { ExFlow } from "@/app/_components/platform/expeditions/Flow";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Input } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { nextStep, NO_REWARD_SENTENCE, REFERRAL_LINK_SENTENCE, REFERRAL_STEPS, REFERRED_BUILDERS, referralStatus, referralTotals, stepsReached } from "@/lib/platform/referrals";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Referrals - LOADOUT" };

// Referrals: the rule, the link and the list. A referral counts real builders, not accounts: it qualifies after the first approved
// ship. Reward amounts are open, so none is stated. There is no link and nobody referred yet, and the page says so.
export default async function ReferralsPage() {
  await requireViewer();
  const totals = referralTotals(REFERRED_BUILDERS);

  return (
    <div className="pf-ref">
      <PageHeader title="Referrals" lead="Invite other builders. A referral counts once the builder you invited has an approved ship." />

      <Callout tone="info" title="Not open yet">
        Referrals open with the platform release. This page shows how they will work.
      </Callout>

      <section className="pf-ref-section pf-ref-rule pf-paper" aria-labelledby="count-heading">
        <h2 id="count-heading" className="pf-z-heading">When a referral counts</h2>
        <p>A referral counts real builders, not accounts. It qualifies only after the builder you invited has done all of this, in order.</p>
        <ExFlow steps={REFERRAL_STEPS} current={null} label="Steps before a referral counts" />
        <p className="pf-ref-note pf-z-note">{NO_REWARD_SENTENCE}</p>
      </section>

      <section className="pf-ref-section pf-paper" aria-labelledby="invite-heading">
        <h2 id="invite-heading" className="pf-z-heading">Your invite link</h2>
        <div className="pf-ref-invite">
          <Field label="Invite link" hint={REFERRAL_LINK_SENTENCE} id="invite-link">
            <Input type="text" value="" placeholder="No link yet" disabled readOnly />
          </Field>
          <Button disabled>Copy link</Button>
        </div>
      </section>

      <section className="pf-ref-section pf-paper" aria-labelledby="referred-heading">
        <h2 id="referred-heading" className="pf-z-heading">
          Referred builders <span className="pf-ref-count pf-z-figure" data-size="md">{totals.referred}</span>
        </h2>
        {REFERRED_BUILDERS.length === 0 ? (
          <EmptyState title="No referred builders yet">Builders who join through your link are listed here, with the step each one has reached.</EmptyState>
        ) : (
          <div className="pf-table-wrap">
            <table className="pf-table pf-z-table">
              <caption className="pf-sr">Builders who joined through your link</caption>
              <thead>
                <tr>
                  <th scope="col">Builder</th>
                  <th scope="col">Step reached</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {REFERRED_BUILDERS.map((builder) => (
                  <tr key={builder.handle}>
                    <th scope="row">{builder.handle}</th>
                    <td>
                      {stepsReached(builder.completed)} of {REFERRAL_STEPS.length}
                      {nextStep(builder.completed) ? `, next: ${nextStep(builder.completed)?.label}` : ""}
                    </td>
                    <td>{referralStatus(builder.completed) === "qualified" ? "Counts" : "Waiting"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
