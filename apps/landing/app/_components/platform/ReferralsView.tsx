import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Input } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { nextStep, NO_REWARD_SENTENCE, REFERRAL_LINK_SENTENCE, REFERRAL_STEPS, referralStatus, referralTotals, stepsReached, type ReferredBuilder } from "@/lib/platform/referrals";
import { ExFlow } from "./expeditions/Flow";
import { SectionLine } from "./SectionLine";
import { ShopNote } from "./ShopNote";
import "./referrals.css";

// Referrals as plain props: the rule as five numbered steps across the page, then the invite link beside the builders who used it. A
// referral counts real builders, not accounts: it qualifies after the first approved ship. Reward amounts are open, so none is stated.
export function ReferralsView({ builders }: Readonly<{ builders: readonly ReferredBuilder[] }>) {
  return (
    <div className="pf-ref">
      <PageHeader
        art="hero-left"
        title="Referrals"
        lead={<ShopNote tag="Not open yet">Referrals open with the platform release. This page shows how they will work.</ShopNote>}
      />

      <section className="pf-ref-rule" aria-labelledby="count-heading">
        <SectionLine id="count-heading" title="When a referral counts" />
        <p className="pf-ref-text">A referral counts real builders, not accounts. It qualifies only after the builder you invited has done all of this, in order.</p>
        <div className="pf-ref-steps pf-plate">
          <ExFlow steps={REFERRAL_STEPS} current={null} label="Steps before a referral counts" />
        </div>
        <p className="pf-ref-note">{NO_REWARD_SENTENCE}</p>
      </section>

      <section aria-labelledby="invite-heading">
        <SectionLine id="invite-heading" title="Your invite link" />
        <div className="pf-ref-invite pf-plate">
          <Field label="Invite link" hint={REFERRAL_LINK_SENTENCE} id="invite-link">
            <Input type="text" value="" placeholder="No link yet" disabled readOnly />
          </Field>
          <Button disabled>Copy link</Button>
        </div>
      </section>

      <section aria-labelledby="referred-heading">
        <SectionLine id="referred-heading" title="Referred builders" count={<>{referralTotals(builders).referred}<span className="pf-sr"> in all</span></>} />
        {builders.length === 0 ? (
          <EmptyState title="No referred builders yet">Builders who join through your link are listed here, with the step each one has reached.</EmptyState>
        ) : (
          <div className="pf-table-wrap pf-plate">
            <table className="pf-table">
              <caption className="pf-sr">Builders who joined through your link</caption>
              <thead>
                <tr>
                  <th scope="col">Builder</th>
                  <th scope="col">Step reached</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {builders.map((builder) => (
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
