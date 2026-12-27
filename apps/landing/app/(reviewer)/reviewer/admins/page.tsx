import "@/reviewer-dash/app/_ui/stacked-table.css";
import "../fulfillment/desk.css";
import "./team.css";
import Link from "next/link";
import { FilterMenu, FilterOptions } from "../fulfillment/FilterPanel";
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
  Button,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  Details,
  Flash,
  Input,
  LinkTabs,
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

const TABS = [
  { key: "people", href: "/admins", label: "People" },
  { key: "self-review", href: "/admins?tab=self-review", label: "Self-review" },
  { key: "log", href: "/admins?tab=log", label: "Team log" },
];

export default async function AdminsPage({ searchParams }: { searchParams: Promise<{ error?: string; ok?: string; role?: string; q?: string; tab?: string }> }) {
  await requirePage("owner");
  const { error, ok, role: picked, q, tab: asked } = await searchParams;
  const tab = TABS.some((item) => item.key === asked) ? asked! : "people";

  return (
    <div className="flex flex-col gap-4 [&>header]:mb-0">
      <PageHeader
        title="Team & roles"
        description="Every change is written to the team log."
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

      <LinkTabs tabs={TABS} active={tab} />

      {/* Awaited here, not rendered as an async child, so the list is part of the page's own render. */}
      {tab === "people" && (await People({ picked, query: q?.trim() ?? "" }))}
      {tab === "self-review" && <SelfReviewCard />}
      {tab === "log" && (
        <div id="team-log">
          <TeamLog />
        </div>
      )}
    </div>
  );
}

// One line per person: their roles as chips. A chip's cross removes that role; the reviewer chip opens their page instead.
async function People({ picked, query }: { picked?: string; query: string }) {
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
  const needle = query.toLowerCase();
  const shown = everyone.filter((id) => (!filter || holders[filter.key].has(id)) && (!needle || `${names.get(id) ?? ""} ${id}`.toLowerCase().includes(needle)));

  return (
    <>
      {owners.length === 0 && <Callout tone="danger">Nobody is an owner. No owner is set in the deployment settings.</Callout>}

      <div className="tm-bar">
        <form action="/admins" className="flex flex-wrap items-center gap-2">
          <Input type="search" name="q" defaultValue={query} key={query} aria-label="Search people" placeholder="Name or handle" className="w-48" />
          <Button type="submit" size="sm" variant="outline">Search</Button>
          <div className="fd-menus" key={`${query}|${filter?.key ?? ""}`}>
            <FilterMenu label="Role" summary={filter?.label ?? "Everyone"}>
              <FilterOptions
                name="role"
                selected={[filter?.key ?? ""]}
                options={[{ key: "", label: `Everyone (${everyone.length})` }, ...ROLES.map((role) => ({ key: role.key, label: `${role.label} (${holders[role.key].size})` }))]}
              />
            </FilterMenu>
          </div>
        </form>

        <details name="fd-filter" className="fd-menu tm-add">
          <summary>Add person</summary>
          <form action={addPerson} aria-label="Add person" className="fd-menu-panel tm-add-panel">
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
            <Input name="slackId" required placeholder="Handle or Slack ID" aria-label="Handle or Slack ID" className="hc-mono" />
            <Input name="name" placeholder="Name (reviewers, optional)" aria-label="Name (reviewers only, optional)" />
            <ActionButton pendingLabel="Adding...">Add</ActionButton>
          </form>
        </details>
      </div>

      <Card padding="flush">
        <ul className="tm-list">
          {shown.map((id) => (
            <li key={id} className="tm-row">
              <span className="tm-person">
                <Person id={id} names={names} />
              </span>
              <ul className="tm-roles" aria-label={`Roles of ${names.get(id) ?? id}`}>
                {ROLES.filter((role) => holders[role.key].has(id)).map((role) => (
                  <li key={role.key}>
                    {role.key === "reviewer" ? (
                      <ReviewerChip id={id} name={names.get(id) ?? id} permissions={reviewers.get(id)?.permissions ?? []} finalReviewer={secondPassIds.includes(id)} />
                    ) : role.remove ? (
                      <form action={role.remove} className="tm-chip">
                        <input type="hidden" name="slackId" value={id} />
                        {role.badge}
                        <ActionButton variant="ghost" size="sm" pendingLabel="…" confirm={`Remove ${names.get(id) ?? id}?`}>
                          <span aria-hidden="true">×</span>
                          <span className="sr-only">Remove {role.badge} role from {names.get(id) ?? id}</span>
                        </ActionButton>
                      </form>
                    ) : (
                      <Badge>{role.badge}</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {shown.length === 0 && <li className="tm-row"><Muted>Nobody matches.</Muted></li>}
        </ul>
      </Card>

      <p className="hc-caption m-0 text-sm">Owners are set in the deployment settings. A reviewer is changed or removed on their own page.</p>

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

      <AdminMarkerCard holders={markers} />
    </>
  );
}

// The reviewer chip says what their access covers and opens their page, where it is changed and where they are removed.
function ReviewerChip({ id, name, permissions, finalReviewer }: { id: string; name: string; permissions: string[]; finalReviewer: boolean }) {
  const scope = reviewQueueScopeFor(permissions);
  const extras = [
    finalReviewer || permissions.includes(SECOND_PASS) ? "Final" : null,
    scope === "both" ? null : `${scope === "hardware" ? "Hardware" : "Software"} only`,
    permissions.includes(EDIT_SUBMISSION) ? "Edits submissions" : null,
  ].filter(Boolean);
  return (
    <Link href={`/reviewers/${encodeURIComponent(id)}`} className="tm-chip tm-chip-link">
      Reviewer
      {extras.length > 0 && <span className="hc-muted">{extras.join(" · ")}</span>}
      <span className="sr-only">: manage {name}</span>
      <span aria-hidden="true">›</span>
    </Link>
  );
}
