import "@/reviewer-dash/app/_ui/stacked-table.css";
import { canDecide } from "@/lib/reviewer/moderation";
import { ActionsHeader } from "@/reviewer-dash/app/_components/ActionsHeader";
import { requirePage, can } from "@/reviewer-dash/lib/guard";
import { LOG_LABEL, LOG_TONE } from "@/reviewer-dash/lib/moderationLabels";
import { BuilderName } from "@/reviewer-dash/app/_components/BuilderName";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";

import { pageBans, pageBanLog, pageBanProposals, banIsActive } from "@/reviewer-dash/lib/db";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import { banLength } from "@/reviewer-dash/lib/sample/moderation-data";
import { LiftBanForm } from "@/reviewer-dash/app/_components/Moderate";
import { confirmBanProposal, rejectBanProposal } from "@/reviewer-dash/app/actions";
import {
  ActionButton,
  Badge,
  Card,
  EmptyRow,
  Flash,
  LinkTabs,
  Muted,
  PageHeader,
  Table,
  formatDate,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const DESCRIPTIONS = {
  bans: "Every ban ever issued, newest first. Lifting removes all active bans for that builder.",
  proposed: "A ban is proposed by one person and confirmed by a different owner. Whoever proposed it cannot confirm it.",
  logs: "Every ban proposal, ban, lift and warning with who did it, newest first.",
};


export default async function BansPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; page?: string; error?: string; ok?: string }>;
}) {
  // Moderators read every tab and may withdraw a ban they proposed themselves; confirming, rejecting and lifting stay with owners.
  const access = await requirePage("moderator");
  const canConfirm = can(access, "owner");
  const owner = canConfirm;
  const { tab, page, error, ok } = await searchParams;
  const me = access.session.slackId;
  const active = tab === "logs" ? "logs" : tab === "proposed" ? "proposed" : "bans";
  const [banPage, logPage, proposalPage] = await Promise.all([
    active === "bans" ? pageBans(page) : null,
    active === "logs" ? pageBanLog(page) : null,
    // Read on every tab: the Proposed tab shows how many are waiting.
    pageBanProposals(active === "proposed" ? page : undefined),
  ]);
  const bans = banPage?.rows ?? [];
  const log = logPage?.rows ?? [];
  const proposals = proposalPage.rows;
  const slot = banPage ?? logPage ?? (active === "proposed" ? proposalPage : null);
  // A move on a sample builder is saved under the staff member's id; show the name.
  const names = await slackHandles([...proposals.map((p) => p.proposed_by), ...log.map((r) => r.actor)]);

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader title="Bans" description={DESCRIPTIONS[active]} />
      <Flash error={error} ok={ok} />

      <Card padding="flush">
        <LinkTabs
          active={active}
          tabs={[
            { key: "bans", href: "/bans", label: "Bans" },
            {
              key: "proposed",
              href: "/bans?tab=proposed",
              label: "Proposed",
              count: proposalPage.total || undefined,
            },
            { key: "logs", href: "/bans?tab=logs", label: "Ban log" },
          ]}
        />

        {active === "bans" && (
          <div className="stk">
            <Table headers={["Builder", "Reason", "Banned by", "Ends", "Status", "Issued", <ActionsHeader key="a" />]}>
              {bans.map((b) => {
                const isActive = banIsActive(b);
                return (
                  <tr key={b.id}>
                    <td>
                      <BuilderName id={b.user_id} linked={owner}>
                        {b.users?.display_name || b.user_id}
                      </BuilderName>
                    </td>
                    <td className="max-w-72 min-w-48 whitespace-normal" data-wide>
                      {b.reason ? (
                        <div className="line-clamp-2 break-words" title={b.reason}>
                          {b.reason}
                        </div>
                      ) : (
                        <Muted>-</Muted>
                      )}
                    </td>
                    <td data-label="By">{b.banned_by}</td>
                    <td className="whitespace-nowrap" data-label="Ends">
                      <Muted>{b.expires_at ? formatDateTime(b.expires_at) : "Permanent"}</Muted>
                    </td>
                    <td>
                      {isActive ? (
                        <Badge tone="danger">Active</Badge>
                      ) : b.lifted_at ? (
                        <Badge tone="success">Lifted</Badge>
                      ) : (
                        <Badge>Expired</Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap" data-label="Issued">
                      <Muted>{formatDate(b.created_at)}</Muted>
                    </td>
                    <td className="text-right" data-end>{isActive && canConfirm && <LiftBanForm userId={b.user_id} name={b.users?.display_name || b.user_id} from="bans" />}</td>
                  </tr>
                );
              })}
              {bans.length === 0 && <EmptyRow colSpan={7} title="No bans issued yet" icon="checkmark-all" />}
            </Table>
          </div>
        )}

        {active === "proposed" && (
          <div className="stk">
            <Table headers={["Builder", "Reason", "Length", "Proposed", <ActionsHeader key="a" />]}>
              {proposals.map((p) => {
                const name = p.users?.display_name || p.user_id;
                // A database row names its proposer by Person id; a sample row by sample handle.
                const own = p.proposed_by_id ? p.proposed_by_id === access.session.personId : !canDecide({ proposedBy: p.proposed_by }, me);
                return (
                  <tr key={p.id}>
                    <td>
                      <BuilderName id={p.user_id} linked={owner}>
                        {name}
                      </BuilderName>
                    </td>
                    <td className="max-w-md break-words" data-wide>{p.reason}</td>
                    <td className="whitespace-nowrap" data-label="Length">{banLength(p.days)}</td>
                    <td data-label="Proposed by">
                      {names.get(p.proposed_by) ?? p.proposed_by}
                      {own && (
                        <div className="mt-1">
                          <Badge outline>You proposed this</Badge>
                        </div>
                      )}
                      <div className="text-xs">
                        <Muted>{formatDateTime(p.created_at)}</Muted>
                      </div>
                    </td>
                    <td data-end>
                      {canConfirm || own ? (
                        <div className="flex flex-col items-end gap-2">
                          <div className="flex justify-end gap-2">
                            {!own && (
                              <form action={confirmBanProposal}>
                                <input type="hidden" name="id" value={p.id} />
                                <ActionButton
                                  variant="danger"
                                  size="sm"
                                  pendingLabel="Confirming..."
                                  confirm={`Confirm the ban on ${name}?`}
                                >
                                  Confirm ban
                                </ActionButton>
                              </form>
                            )}
                            <form action={rejectBanProposal}>
                              <input type="hidden" name="id" value={p.id} />
                              <ActionButton variant="outline" size="sm" pendingLabel={own ? "Withdrawing..." : "Rejecting..."}>
                                {own ? "Withdraw" : "Reject"}
                              </ActionButton>
                            </form>
                          </div>
                          {own && <Muted className="text-xs">A different owner has to confirm it.</Muted>}
                        </div>
                      ) : (
                        <Muted className="text-xs">Only owners can decide</Muted>
                      )}
                    </td>
                  </tr>
                );
              })}
              {proposals.length === 0 && (
                <EmptyRow colSpan={5} title="No bans waiting on confirmation" icon="checkmark-all" />
              )}
            </Table>
          </div>
        )}

        {active === "logs" && (
          <div className="stk">
            <Table headers={["Action", "Who", "Builder", "Detail", "When"]}>
              {log.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Badge tone={LOG_TONE[r.action] ?? "neutral"}>{LOG_LABEL[r.action] ?? r.action}</Badge>
                  </td>
                  <td className="font-bold" data-label="By">{names.get(r.actor) ?? r.actor}</td>
                  <td>
                    <BuilderName id={r.user_id} linked={owner}>
                      {r.player_name}
                    </BuilderName>
                  </td>
                  <td className="max-w-md break-words" data-wide>{r.detail}</td>
                  <td className="whitespace-nowrap">
                    <Muted>{formatDateTime(r.created_at)}</Muted>
                  </td>
                </tr>
              ))}
              {log.length === 0 && <EmptyRow colSpan={5} title="No ban actions yet" icon="history" />}
            </Table>
          </div>
        )}
      </Card>
      {slot && <ListPager slot={slot} className="-mt-6" hrefFor={(n) => (active === "bans" ? `/bans?page=${n}` : `/bans?tab=${active}&page=${n}`)} />}
    </div>
  );
}
