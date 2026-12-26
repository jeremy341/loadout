import "@/reviewer-dash/app/_ui/stacked-table.css";
import type { ReactNode } from "react";
import { ActionsHeader } from "@/reviewer-dash/app/_components/ActionsHeader";
import {
  requirePage,
  ownerSlackIds,
  secondPassSlackIds,
  reviewQueueScopeFor,
  REVIEW,
  NO_REVIEW,
  SECOND_PASS,
  EDIT_SUBMISSION,
  FRAUD_REVIEW,
} from "@/reviewer-dash/lib/guard";
import { FULFILMENT_LEAD, MODERATOR } from "@/lib/reviewer/access";
import { listAdmins, listHelpers, listFulfillers } from "@/reviewer-dash/lib/db";
import { slackHandles } from "@/reviewer-dash/lib/slack";
import {
  addReviewer,
  addFraudReviewer,
  removeFraudReviewer,
  addHelperAction,
  removeHelperAction,
  addFulfillerAction,
  removeFulfillerAction,
  addModerator,
  removeModerator,
  addFulfilmentLead,
  removeFulfilmentLead,
  removeAdminMarker,
} from "@/reviewer-dash/app/actions";
import { databaseConfigured } from "@/lib/platform/db";
import { adminMarkerHolders } from "../superadmin/bootstrap";
import { TeamLog } from "@/reviewer-dash/app/_components/TeamLog";
import { TeamDataNote } from "@/reviewer-dash/app/_components/TeamDataNote";
import { SelfReviewCard } from "@/reviewer-dash/app/_components/SelfReviewCard";
import {
  ActionButton,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  Details,
  EmptyRow,
  Flash,
  Input,
  Mono,
  Muted,
  PageHeader,
  Table,
  TextLink,
  type GlyphName,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

// The team page. The roles are listed in lib/reviewer/access.ts:
// - Owners come from LOADOUT_OWNER_EMAILS only, so they're shown read-only here.
//   Nothing on this page (or anywhere on the site) can make an owner.
// - Reviewers, integrity reviewers (Pixl: fraud reviewers), ticket helpers, fulfillers, moderators and fulfilment leads are managed
//   below. Every add and remove goes through setTeamPerms, which writes the RoleGrant and the team log in one audited change. This is
//   the one page that adds or removes staff (owner decision, 21 Dec 2026): Tickets, Reviewers and Fulfillers only list people. Removing
//   a reviewer needs a written reason, so it sits on their own page, opened with Manage here, beside their access settings.

// Rows are keyed by the team identifier, which for a signed-up account without a handle or Slack ID is its internal id. The name
// leads and the identifier stays beside it, so two people with the same name can still be told apart.
function Person({ id, names }: { id: string; names: Map<string, string> }) {
  const name = names.get(id) ?? id;
  if (name === id) return <Mono>{id}</Mono>;
  return (
    <>
      {name}{" "}
      <Muted className="text-xs font-normal">
        <Mono>{id}</Mono>
      </Muted>
    </>
  );
}

function SlackIdForm({
  action,
  label,
  withName = false,
}: {
  action: (formData: FormData) => Promise<void>;
  label: string;
  withName?: boolean;
}) {
  return (
    <div className="px-4 pb-4">
      <Details summary={label}>
        <form action={action} className="flex flex-wrap items-end gap-2">
      {withName && <Input name="name" placeholder="Name (optional)" aria-label="Name (optional)" className="max-w-48" />}
          <Input name="slackId" required placeholder="Handle or Slack ID" aria-label={`${label}, handle`} className="hc-mono max-w-56" />
          <ActionButton icon="member-add" pendingLabel="Adding...">
            {label}
          </ActionButton>
        </form>
      </Details>
    </div>
  );
}

function PeopleCard({
  title,
  icon,
  ids,
  names,
  add,
  addLabel,
  remove,
  note,
}: {
  title: string;
  icon: GlyphName;
  ids: string[];
  names: Map<string, string>;
  add: (formData: FormData) => Promise<void>;
  addLabel: string;
  remove: (formData: FormData) => Promise<void>;
  note?: ReactNode;
}) {
  return (
    <Card padding="flush">
      <CardHeader title={title} icon={icon} count={ids.length} />
      <SlackIdForm action={add} label={addLabel} />
      {note && <p className="hc-caption px-4 pb-4 text-sm">{note}</p>}
      <div className="stk">
        <Table headers={["Person", <ActionsHeader key="a" />]}>
          {ids.map((id) => (
            <tr key={id}>
              <td className="font-bold">
                <Person id={id} names={names} />
              </td>
              <td className="text-right" data-end>
                <form action={remove}>
                  <input type="hidden" name="slackId" value={id} />
                  <ActionButton variant="ghost" size="sm" pendingLabel="Removing..." confirm={`Remove ${names.get(id) ?? id}?`}>
                    Remove
                  </ActionButton>
                </form>
              </td>
            </tr>
          ))}
          {ids.length === 0 && <EmptyRow colSpan={2} title="Nobody yet" icon={icon} />}
        </Table>
      </div>
    </Card>
  );
}

// The two roles LOADOUT added (lib/reviewer/access.ts): each is one grant on the person's team row, added and removed here.
function DeskRoleCards({ admins, names }: { admins: { slack_id: string; permissions: string[] }[]; names: Map<string, string> }) {
  return (
    <>
      <PeopleCard
        title="Moderators"
        icon="private"
        names={names}
        ids={admins.filter((a) => a.permissions.includes(MODERATOR)).map((a) => a.slack_id)}
        add={addModerator}
        addLabel="Add moderator"
        remove={removeModerator}
        note="Moderators read reports, violations and bans, close reports, warn builders and propose bans. Only an owner confirms or lifts a ban."
      />

      <PeopleCard
        title="Fulfilment leads"
        icon="package"
        names={names}
        ids={admins.filter((a) => a.permissions.includes(FULFILMENT_LEAD)).map((a) => a.slack_id)}
        add={addFulfilmentLead}
        addLabel="Add fulfilment lead"
        remove={removeFulfilmentLead}
        note="A lead works the order queue like a fulfiller, and can also take over a claim, mark an order delivered and approve an over-budget order someone else flagged. Cancelling, refunds and corrections stay with owners."
      />
    </>
  );
}

// The admin marker (lib/platform/impersonation.ts) is not a team permission. It is listed only while someone holds it.
function AdminMarkerCard({ holders }: { holders: { id: string; displayName: string; handle: string | null }[] }) {
  if (holders.length === 0) return null;
  return (
    <Card padding="flush">
      <CardHeader title="Admin markers" icon="admin-badge" count={holders.length} />
      <p className="hc-caption px-4 pb-4 text-sm">
        A reviewer with this marker can act as a builder to see their dashboard. Removing someone as a reviewer removes it too.
      </p>
      <div className="stk">
        <Table headers={["Person", <ActionsHeader key="a" />]}>
          {holders.map((person) => (
            <tr key={person.id}>
              <td className="font-bold">
                {person.displayName} {person.handle && <Muted className="text-xs font-normal"><Mono>{person.handle}</Mono></Muted>}
              </td>
              <td className="text-right" data-end>
                <form action={removeAdminMarker}>
                  <input type="hidden" name="personId" value={person.id} />
                  <ActionButton variant="ghost" size="sm" pendingLabel="Removing..." confirm={`Remove the admin marker from ${person.displayName}?`}>
                    Remove
                  </ActionButton>
                </form>
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </Card>
  );
}

export default async function AdminsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string }> }) {
  await requirePage("owner");
  const { error, ok } = await searchParams;
  const [owners, admins, helpers, fulfillers, secondPassIds, markers] = await Promise.all([ownerSlackIds(), listAdmins(), listHelpers(), listFulfillers(), secondPassSlackIds(), databaseConfigured() ? adminMarkerHolders() : []]);
  const reviewers = admins.filter(
    (a) => a.permissions.includes(REVIEW) && !a.permissions.includes(NO_REVIEW),
  );
  const names = await slackHandles([...owners, ...[...helpers, ...fulfillers].map((p) => p.slack_user_id), ...admins.map((a) => a.slack_id)]);

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader
        title="Team & roles"
        description="Owners can do everything. Reviewers only work the review queue, helpers only work tickets, fulfillers only work the order queue, moderators only work reports and bans. Staff are added and removed here and nowhere else, and every change is written to the team log."
        actions={
          <ButtonLink href="/review/pay" variant="outline" size="sm" icon="purse-fill">
            Reviewer pay
          </ButtonLink>
        }
      />

      <TeamDataNote />

      {(error || ok) && <Flash error={error} ok={ok} />}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Card padding="flush">
          <CardHeader title="Owners" icon="admin-badge" count={owners.length} />
          <div className="stk">
            <Table headers={["Owner"]}>
              {owners.map((id) => (
                <tr key={id}>
                  <td className="font-bold">
                    <Person id={id} names={names} />
                  </td>
                </tr>
              ))}
              {owners.length === 0 && (
                <EmptyRow colSpan={1} title="Nobody is an owner" icon="admin-badge">
                  No owner is set in the deployment settings.
                </EmptyRow>
              )}
            </Table>
          </div>
          <p className="hc-caption p-4 text-sm">
            Owners come from the owner list in the deployment settings only. Change it there and redeploy; it
            can&apos;t be changed from this site or the database.
          </p>
        </Card>

        <Card padding="flush">
          <CardHeader
            title="Reviewers"
            icon="checkmark"
            count={reviewers.length}
            action={
              <ButtonLink href="/reviewers" variant="ghost" size="sm">
                Stats and settings
              </ButtonLink>
            }
          />
          <SlackIdForm action={addReviewer} label="Add reviewer" withName />
          <p className="hc-caption px-4 pb-4 text-sm">
            Final reviewer, queue scope (software or hardware), edit-submission access and removal are on each reviewer&apos;s page.
          </p>
          <div className="stk">
            <Table headers={["Reviewer", "Handle", "Access", <ActionsHeader key="a" />]}>
              {reviewers.map((r) => {
                const scope = reviewQueueScopeFor(r.permissions);
                const finalReviewer = r.permissions.includes(SECOND_PASS) || secondPassIds.includes(r.slack_id);
                const href = `/reviewers/${encodeURIComponent(r.slack_id)}`;
                return (
                  <tr key={r.slack_id}>
                    <td>
                      <TextLink href={href} className="font-bold">
                        {r.name || r.slack_id}
                      </TextLink>
                    </td>
                    <td>
                      <Mono>{r.slack_id}</Mono>
                    </td>
                    <td data-label="Access">
                      <div className="flex flex-wrap gap-1">
                        {finalReviewer && <Badge outline>Final reviewer</Badge>}
                        {scope !== "both" && (
                          <Badge outline>
                            <span className="capitalize">{scope}</span> only
                          </Badge>
                        )}
                        {r.permissions.includes(EDIT_SUBMISSION) && <Badge outline>Edits submissions</Badge>}
                        {!finalReviewer && scope === "both" && !r.permissions.includes(EDIT_SUBMISSION) && (
                          <Muted>-</Muted>
                        )}
                      </div>
                    </td>
                    <td className="text-right" data-end>
                      <ButtonLink href={href} variant="ghost" size="sm">
                        Manage
                      </ButtonLink>
                    </td>
                  </tr>
                );
              })}
              {reviewers.length === 0 && <EmptyRow colSpan={4} title="No reviewers yet" icon="checkmark" />}
            </Table>
          </div>
        </Card>

        <PeopleCard
          title="Integrity reviewers"
          icon="view"
          names={names}
          ids={admins.filter((a) => a.permissions.includes(FRAUD_REVIEW)).map((a) => a.slack_id)}
          add={addFraudReviewer}
          addLabel="Add integrity reviewer"
          remove={removeFraudReviewer}
          note="Sees the Fraud reviews tab (AI-use and double-dip flags) and nothing else. Final reviewers already see it."
        />

        <PeopleCard
          title="Helpers"
          icon="support-fill"
          names={names}
          ids={helpers.map((h) => h.slack_user_id)}
          add={addHelperAction}
          addLabel="Add helper"
          remove={removeHelperAction}
          note="Helpers answer tickets. Nothing else on this site opens for them."
        />

        <PeopleCard
          title="Fulfillers"
          icon="package-seam"
          names={names}
          ids={fulfillers.map((f) => f.slack_user_id)}
          add={addFulfillerAction}
          addLabel="Add fulfiller"
          remove={removeFulfillerAction}
          note="Fulfillers pack and ship orders. Nothing else on this site opens for them. Someone still holding open orders can't be removed until those are taken over or finished."
        />

        <DeskRoleCards admins={admins} names={names} />

        <AdminMarkerCard holders={markers} />

        <SelfReviewCard />
      </div>

      <div id="team-log">
        <TeamLog />
      </div>
    </div>
  );
}
