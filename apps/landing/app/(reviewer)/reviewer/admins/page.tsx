import "@/reviewer-dash/app/_ui/stacked-table.css";
import Link from "next/link";
import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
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
  Callout,
  Card,
  CardHeader,
  CountBadge,
  Details,
  EmptyRow,
  Flash,
  Input,
  Mono,
  Muted,
  NativeSelect,
  PageHeader,
  Table,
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

type RoleKey = "owner" | "reviewer" | "integrity" | "helper" | "fulfiller" | "moderator" | "lead";
type TeamAction = (formData: FormData) => Promise<void>;

// Every role on the page, in the order it is listed. Owners have no add or remove: they come from the deployment settings. A reviewer
// is removed on their own page, with a reason, so there is no remove here.
const ROLES: { key: RoleKey; label: string; badge: string; add?: TeamAction; remove?: TeamAction; about: string }[] = [
  { key: "owner", label: "Owners", badge: "Owner", about: "Owners can do everything. They come from the owner list in the deployment settings only. Change it there and redeploy; it can't be changed from this site or the database." },
  { key: "reviewer", label: "Reviewers", badge: "Reviewer", add: addReviewer, about: "Reviewers only work the review queue. Final reviewer, queue scope (software or hardware), edit-submission access and removal are on each reviewer's page." },
  { key: "integrity", label: "Integrity reviewers", badge: "Integrity reviewer", add: addFraudReviewer, remove: removeFraudReviewer, about: "Sees the Fraud reviews tab (AI-use and double-dip flags) and nothing else. Final reviewers already see it." },
  { key: "helper", label: "Helpers", badge: "Helper", add: addHelperAction, remove: removeHelperAction, about: "Helpers answer tickets. Nothing else on this site opens for them." },
  { key: "fulfiller", label: "Fulfillers", badge: "Fulfiller", add: addFulfillerAction, remove: removeFulfillerAction, about: "Fulfillers pack and ship orders. Nothing else on this site opens for them. Someone still holding open orders can't be removed until those are taken over or finished." },
  { key: "moderator", label: "Moderators", badge: "Moderator", add: addModerator, remove: removeModerator, about: "Moderators read reports, violations and bans, close reports, warn builders and propose bans. Only an owner confirms or lifts a ban." },
  { key: "lead", label: "Fulfilment leads", badge: "Fulfilment lead", add: addFulfilmentLead, remove: removeFulfilmentLead, about: "A lead works the order queue like a fulfiller, and can also take over a claim, mark an order delivered and approve an over-budget order someone else flagged. Cancelling, refunds and corrections stay with owners." },
];

// The one add form hands its fields to the picked role's own action, which checks access and writes the team log itself.
async function addPerson(formData: FormData): Promise<void> {
  "use server";
  await ROLES.find((role) => role.key === formData.get("role"))?.add?.(formData);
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

export default async function AdminsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; role?: string }> }) {
  await requirePage("owner");
  const { error, ok, role: picked } = await searchParams;
  const [owners, admins, helpers, fulfillers, secondPassIds, markers] = await Promise.all([ownerSlackIds(), listAdmins(), listHelpers(), listFulfillers(), secondPassSlackIds(), databaseConfigured() ? adminMarkerHolders() : []]);
  const names = await slackHandles([...owners, ...[...helpers, ...fulfillers].map((p) => p.slack_user_id), ...admins.map((a) => a.slack_id)]);

  const withGrant = (grant: string) => admins.filter((a) => a.permissions.includes(grant)).map((a) => a.slack_id);
  const reviewers = new Map(admins.filter((a) => a.permissions.includes(REVIEW) && !a.permissions.includes(NO_REVIEW)).map((a) => [a.slack_id, a]));
  for (const [id, reviewer] of reviewers) if (reviewer.name) names.set(id, reviewer.name);
  const holders: Record<RoleKey, Set<string>> = {
    owner: new Set(owners),
    reviewer: new Set(reviewers.keys()),
    integrity: new Set(withGrant(FRAUD_REVIEW)),
    helper: new Set(helpers.map((h) => h.slack_user_id)),
    fulfiller: new Set(fulfillers.map((f) => f.slack_user_id)),
    moderator: new Set(withGrant(MODERATOR)),
    lead: new Set(withGrant(FULFILMENT_LEAD)),
  };
  const filter = ROLES.find((role) => role.key === picked);
  const everyone = [...new Set(ROLES.flatMap((role) => [...holders[role.key]]))];
  const shown = filter ? everyone.filter((id) => holders[filter.key].has(id)) : everyone;

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader
        title="Team & roles"
        description="Staff are added and removed here and nowhere else. Every change is written to the team log."
        actions={
          <>
            <ButtonLink href="/reviewers" variant="ghost" size="sm">
              Reviewer stats
            </ButtonLink>
            <ButtonLink href="/review/pay" variant="outline" size="sm" icon="purse-fill">
              Reviewer pay
            </ButtonLink>
          </>
        }
      />

      <TeamDataNote />

      {(error || ok) && <Flash error={error} ok={ok} />}
      {owners.length === 0 && <Callout tone="danger">Nobody is an owner. No owner is set in the deployment settings.</Callout>}

      <Card>
        <CardHeader title="Add person" icon="member-add" />
        <form action={addPerson} aria-label="Add person" className="flex flex-wrap items-end gap-2">
          <NativeSelect name="role" required defaultValue={filter?.add ? filter.key : ""} key={filter?.key ?? "all"} aria-label="Role">
            <option value="" disabled>
              Pick a role
            </option>
            {ROLES.filter((role) => role.add).map((role) => (
              <option key={role.key} value={role.key}>
                {role.badge}
              </option>
            ))}
          </NativeSelect>
          <Input name="slackId" required placeholder="Handle or Slack ID" aria-label="Handle or Slack ID" className="hc-mono max-w-56" />
          <Input name="name" placeholder="Name (reviewers, optional)" aria-label="Name (reviewers only, optional)" className="max-w-56" />
          <ActionButton icon="member-add" pendingLabel="Adding...">
            Add person
          </ActionButton>
        </form>
      </Card>

      <div className="flex flex-col gap-3">
        <nav className="hc-tabs hc-tabs-wrap" aria-label="Filter by role">
          <SlidingPill id="team-roles" />
          <Link href="/admins" aria-current={filter ? undefined : "page"} className="hc-tab">
            Everyone <CountBadge>{everyone.length}</CountBadge>
          </Link>
          {ROLES.map((role) => (
            <Link key={role.key} href={`/admins?role=${role.key}`} aria-current={filter?.key === role.key ? "page" : undefined} className="hc-tab">
              {role.label} <CountBadge>{holders[role.key].size}</CountBadge>
            </Link>
          ))}
        </nav>

        <Card padding="flush">
          <div className="stk">
            <Table headers={["Person", "Roles"]}>
              {shown.map((id) => (
                <tr key={id} className="align-top">
                  <td className="font-bold">
                    <Person id={id} names={names} />
                  </td>
                  <td data-label="Roles">
                    <ul className="flex flex-col gap-2">
                      {ROLES.filter((role) => holders[role.key].has(id)).map((role) => (
                        <li key={role.key} className="flex flex-wrap items-center gap-2">
                          <Badge>{role.badge}</Badge>
                          {role.key === "owner" && <Muted className="text-xs">Set in deployment settings</Muted>}
                          {role.key === "reviewer" && (
                            <ReviewerAccess id={id} permissions={reviewers.get(id)?.permissions ?? []} finalReviewer={secondPassIds.includes(id)} />
                          )}
                          {role.remove && (
                            <form action={role.remove}>
                              <input type="hidden" name="slackId" value={id} />
                              <ActionButton variant="ghost" size="sm" pendingLabel="Removing..." confirm={`Remove ${names.get(id) ?? id}?`}>
                                Remove<span className="sr-only"> {role.badge} role from {names.get(id) ?? id}</span>
                              </ActionButton>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
              {shown.length === 0 && <EmptyRow colSpan={2} title="Nobody yet" />}
            </Table>
          </div>
        </Card>

        <Details summary="What each role can do">
          <dl className="flex flex-col gap-3 text-sm">
            {ROLES.map((role) => (
              <div key={role.key}>
                <dt className="font-bold">{role.label}</dt>
                <dd className="hc-caption m-0">{role.about}</dd>
              </div>
            ))}
          </dl>
        </Details>
      </div>

      <AdminMarkerCard holders={markers} />

      <SelfReviewCard />

      <div id="team-log">
        <TeamLog />
      </div>
    </div>
  );
}

// What a reviewer's access covers, and the way to their page, where it is changed and where they are removed.
function ReviewerAccess({ id, permissions, finalReviewer }: { id: string; permissions: string[]; finalReviewer: boolean }) {
  const scope = reviewQueueScopeFor(permissions);
  return (
    <>
      {(finalReviewer || permissions.includes(SECOND_PASS)) && <Badge outline>Final reviewer</Badge>}
      {scope !== "both" && (
        <Badge outline>
          <span className="capitalize">{scope}</span> only
        </Badge>
      )}
      {permissions.includes(EDIT_SUBMISSION) && <Badge outline>Edits submissions</Badge>}
      <ButtonLink href={`/reviewers/${encodeURIComponent(id)}`} variant="ghost" size="sm">
        Manage
      </ButtonLink>
    </>
  );
}
