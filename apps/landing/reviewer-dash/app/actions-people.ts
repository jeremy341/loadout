"use server";
// Server actions for the People pages: team (reviewers, integrity reviewers, helpers, fulfillers, moderators, fulfilment leads), projects (archive, reject, ban
// lifts, send back, hours correction) and mass builder actions. Same names and call shapes as Pixl's where the page is Pixl's. They
// check the owner role and run Pixl's input rules. Staff grants use transactional RoleGrant writes; builder bans, lifts and warnings
// use the database moderation functions. Other project actions and sample builders still use the local stores. Messages go through lib/platform/staff-messages.ts.
// A handle stands in for a Slack id. LOADOUT rule for bans: a person only PROPOSES a
// ban (proposeBan); a different owner confirms it on the Bans page (actions-moderation.ts).
import { redirect } from "next/navigation";
import { databaseConfigured, db } from "@/lib/platform/db";
import * as live from "@/lib/platform/moderation-data";
import { isRuleKind } from "@/lib/platform/moderation-rules";
import { revokeAdmin } from "@/app/(reviewer)/reviewer/superadmin/bootstrap";
import { liftProjectBan, setProjectArchived, setProjectRejected } from "@/lib/platform/desk-extras";
import type { FormState } from "@/lib/platform/actions";
import { removeIdea, restoreIdea } from "@/lib/platform/ideas-data";
import { correctApprovedHours, sendBackToReview } from "@/lib/platform/review-actions";
import { canRemoveFulfiller } from "@/lib/platform/shop-rules";
import { findRecipients, sendStaffMessage } from "@/lib/platform/staff-messages";
import { ownerEmails, readViewer } from "@/lib/platform/session";
import { FULFILMENT_LEAD, MODERATOR, type ReviewerAccess } from "@/lib/reviewer/access";
import { requirePage } from "../lib/guard";
import { isRealId } from "../lib/real";
import {
  EDIT_SUBMISSION,
  FRAUD_REVIEW,
  NO_REVIEW,
  REVIEW,
  REVIEW_HARDWARE_ONLY,
  REVIEW_SOFTWARE_ONLY,
  SECOND_PASS,
  type AdminAccess,
  type ReviewQueueScope,
} from "../lib/roles";
import { iso, PROJECTS } from "../lib/sample/index";
import { patchProject, store } from "../lib/sample/store";
import { peopleStore, playerById, playerEdits, TeamChangeRefused, undoPersistedTeamRoleChange, type UndoCheck } from "../lib/sample/people-data";
import { getTeamRoleTarget, isOwnerTarget, rememberTeamChange, setTeamPerms, TeamTargetMissing, type TeamChange } from "../lib/teamPerms";
import { sampleStaffEnabled } from "../lib/sample/role-grants";
import { refererClean, refererPath, withNotice } from "../lib/sample/referer";
import { safeRedirectPath } from "../lib/safeUrl";
import { allBans, allProposals, banLength, changes, nextModerationId } from "../lib/sample/moderation-data";
import { content } from "../lib/sample/content-data";
import { sampleActionRefusal } from "../lib/sample/availability";

const ACCOUNT_READ_ONLY = "A real account's name and email can't be edited from this site.";
const HANDLE_RE = /^[a-z0-9_.-]{2,40}$/;

const actor = (access: AdminAccess): string => access.session.name;
const KEPT_ON_REVIEWER_REMOVAL: readonly string[] = ["helper", "fulfiller", MODERATOR, FULFILMENT_LEAD];

async function fail(message: string, fallback = "/admins"): Promise<never> {
  return redirect(withNotice(await refererPath(fallback), "error", message));
}

async function stay(fallback: string): Promise<never> {
  return redirect(await refererClean(fallback));
}

// A handle no account answers to, or one that may not hold the role, is said on the page. Anything else is a fault and is thrown.
async function saveTeam(access: AdminAccess, change: TeamChange): Promise<void> {
  try {
    await setTeamPerms(access, change);
  } catch (error) {
    if (error instanceof TeamChangeRefused) await fail(error.message);
    if (!(error instanceof TeamTargetMissing)) throw error;
    await fail("Nobody with that handle or Slack ID has an account here yet. Ask them to sign in once, then add them.");
  }
}

// ---- Reviewers ----

export async function setSecondPass(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const enable = formData.get("enable") === "1";
  if (!slackId) return;
  const target = await getTeamRoleTarget(slackId);
  const implicit = await isOwnerTarget(slackId);
  if (!target && !implicit) await fail("That person isn't on the staff roster.", `/reviewers/${slackId}`);
  if (enable && !target?.permissions.includes(REVIEW) && !implicit) await fail("Add them as a reviewer first.", `/reviewers/${slackId}`);
  await saveTeam(access, {
    slackId,
    name,
    update: (before) => {
      if (enable && !before.includes(REVIEW) && !implicit) throw new Error("Add them as a reviewer first.");
      const kept = before.filter((permission) => permission !== SECOND_PASS);
      return enable ? [...kept, SECOND_PASS] : kept;
    },
    label: enable ? "promoted to final reviewer" : "final reviewer removed",
  });
  await stay(`/reviewers/${slackId}`);
}

export async function setEditSubmission(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const enable = formData.get("enable") === "1";
  if (!slackId) return;
  await saveTeam(access, {
    slackId,
    name,
    update: (before) => enable
      ? [...before.filter((permission) => permission !== EDIT_SUBMISSION), EDIT_SUBMISSION]
      : before.filter((permission) => permission !== EDIT_SUBMISSION),
    label: enable ? "edit submission access granted" : "edit submission access removed",
  });
  await stay(`/reviewers/${slackId}`);
}

export async function setReviewQueueAccess(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const scope = String(formData.get("scope") ?? "both") as ReviewQueueScope;
  if (!slackId || !["software", "hardware", "both"].includes(scope)) return;
  const marker = scope === "hardware" ? REVIEW_HARDWARE_ONLY : scope === "software" ? REVIEW_SOFTWARE_ONLY : null;
  await saveTeam(access, {
    slackId,
    name,
    update: (before) => {
      const kept = before.filter((permission) => permission !== REVIEW_HARDWARE_ONLY && permission !== REVIEW_SOFTWARE_ONLY);
      return marker ? [...kept, marker] : kept;
    },
    label: `review queue access set to ${scope}`,
  });
  await stay(`/reviewers/${slackId}`);
}

export async function messageReviewer(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim().slice(0, 500);
  if (!slackId || !message) return;
  const back = `/reviewers/${encodeURIComponent(slackId)}`;
  const [target, implicit] = await Promise.all([getTeamRoleTarget(slackId), isOwnerTarget(slackId)]);
  const isReviewerTeamMember = target?.permissions.some((permission) => !KEPT_ON_REVIEWER_REMOVAL.includes(permission)) ?? false;
  if (!isReviewerTeamMember && !implicit) redirect(withNotice(back, "error", "That person isn't on the review team."));
  const recipients = databaseConfigured() ? await findRecipients([target?.id ?? slackId, slackId]) : [];
  if (recipients.length !== 1) redirect(withNotice(back, "error", "That person has no account here, so nothing was sent."));
  const result = await sendStaffMessage({ actorId: access.session.personId, recipients, title: `Message from ${access.session.name} on the LOADOUT team`.slice(0, 120), body: message });
  if (!result.ok) redirect(withNotice(back, "error", result.message));
  redirect(withNotice(back, "ok", result.dms > 0 ? "Message sent." : "Message sent to their in-app list. They have no Slack account linked."));
}

// A typed handle or Slack ID, matched without regard to case, so "U0ABC" or "@Sam" finds the account. A sample server with no
// match keeps the typed handle (the sample roster takes any name); elsewhere an unknown one is refused in words.
async function staffKey(formData: FormData): Promise<string> {
  const typed = String(formData.get("slackId") ?? "").trim().replace(/^@/, "");
  const lower = typed.toLowerCase();
  if (!HANDLE_RE.test(lower)) await fail("Enter a valid handle or Slack ID (letters, numbers and underscores).");
  if (databaseConfigured()) {
    // Prisma's insensitive match is ILIKE, so % and _ are escaped to be read as themselves.
    const same = { equals: typed.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    const found = await db().person.findMany({ where: { OR: [{ handle: same }, { slackId: same }] }, select: { id: true, handle: true, slackId: true }, take: 2 });
    if (found.length > 1) await fail(`More than one account matches "${typed}". Use the exact Slack ID.`);
    if (found.length === 1) return found[0].handle ?? found[0].slackId ?? found[0].id;
  }
  if (!sampleStaffEnabled()) await fail("Nobody with that handle or Slack ID has an account here yet. Ask them to sign in once, then add them.");
  return lower;
}

// One add to the team: resolve who is meant, write the grant, and say so on the page. A refusal from the team store is a notice.
async function addToTeam(formData: FormData, to: { words: string; back: string; change: (key: string) => Promise<Omit<TeamChange, "slackId">> }): Promise<void> {
  const access = await requirePage("owner");
  const key = await staffKey(formData);
  let problem = "";
  try {
    await setTeamPerms(access, { slackId: key, ...(await to.change(key)) });
  } catch (error) {
    // A refusal or a missing account is said on the page. Anything else is a fault and is thrown.
    if (error instanceof TeamChangeRefused) problem = error.message;
    else if (error instanceof TeamTargetMissing) problem = "Nobody with that handle or Slack ID has an account here yet. Ask them to sign in once, then add them.";
    else throw error;
  }
  if (problem) await fail(problem, to.back);
  redirect(withNotice(await refererClean(to.back), "ok", `Added ${key} as ${to.words}.`));
}

export async function addReviewer(formData: FormData): Promise<void> {
  const name = String(formData.get("name") ?? "").trim();
  await addToTeam(formData, {
    words: "a reviewer",
    back: "/reviewers",
    change: async (key) => {
      const implicit = await isOwnerTarget(key);
      return {
        name,
        update: (before) => {
          const kept = before.filter((permission) => permission !== NO_REVIEW);
          return implicit ? kept : [...kept, REVIEW];
        },
        label: "added",
      };
    },
  });
}

export async function removeReviewer(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
  if (!slackId) return;
  if (!reason) await fail("Write a reason before removing a reviewer.", `/reviewers/${slackId}`);
  const target = await getTeamRoleTarget(slackId);
  const implicit = await isOwnerTarget(slackId);
  if (!target && !implicit) await fail("That person isn't on the staff roster.", `/reviewers/${slackId}`);
  await saveTeam(access, {
    slackId,
    name: target?.displayName ?? peopleStore.admins.get(slackId)?.name ?? "",
    update: (before) => {
      // Removing a reviewer takes the review grants only: the desk roles are their own cards on Team & roles.
      const kept = before.filter((permission) => KEPT_ON_REVIEWER_REMOVAL.includes(permission));
      return implicit ? [...kept, NO_REVIEW] : kept;
    },
    label: "removed",
    reason,
  });
  // The admin marker is not a team permission, so it goes separately: left behind, adding them again would restore impersonation.
  if (target && databaseConfigured()) await revokeAdmin(target.id, access.session.personId);
  redirect("/reviewers");
}

export async function removeAdminMarker(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const personId = String(formData.get("personId") ?? "").trim();
  if (personId && databaseConfigured()) await revokeAdmin(personId, access.session.personId);
  await stay("/admins");
}

// ---- Integrity reviewers (Pixl: fraud reviewers), helpers, fulfillers ----

export async function addFraudReviewer(formData: FormData): Promise<void> {
  await addToTeam(formData, {
    words: "an integrity reviewer",
    back: "/admins",
    change: async (key) => ({
      name: peopleStore.admins.get(key)?.name ?? key,
      update: (before) => (before.includes(FRAUD_REVIEW) ? [...before] : [...before, FRAUD_REVIEW]),
      label: "integrity reviewer added",
    }),
  });
}

export async function removeFraudReviewer(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  if (slackId) {
    const target = await getTeamRoleTarget(slackId);
    if (!target) return fail("That person isn't on the staff roster.");
    await saveTeam(access, {
      slackId,
      name: target.displayName,
      update: (before) => before.filter((permission) => permission !== FRAUD_REVIEW),
      label: "integrity reviewer removed",
    });
  }
  await stay("/admins");
}

export async function addHelperAction(formData: FormData): Promise<void> {
  await addToTeam(formData, {
    words: "a helper",
    back: "/admins",
    change: async (key) => ({ name: key, update: (before) => [...before, "helper"], label: "helper added" }),
  });
}

export async function removeHelperAction(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  if (slackId) {
    const target = await getTeamRoleTarget(slackId);
    if (!target) return fail("That person isn't on the staff roster.");
    await saveTeam(access, { slackId, name: target.displayName, update: (before) => before.filter((permission) => permission !== "helper"), label: "helper removed" });
  }
  await stay("/admins");
}

export async function addFulfillerAction(formData: FormData): Promise<void> {
  await addToTeam(formData, {
    words: "a fulfiller",
    back: "/admins",
    change: async (key) => ({ name: key, update: (before) => [...before, "fulfiller"], label: "fulfiller added" }),
  });
}

// Open claims of a fulfiller, from the database. A sample person (no database row) holds none.
async function openClaimsOf(personId: string): Promise<number> {
  if (!databaseConfigured()) return 0;
  const shop = await db().fulfillmentCommitment.count({ where: { fulfillerId: personId, doneAt: null } });
  return shop + (await db().customOrder.count({ where: { claimedById: personId, status: "accepted", shippedAt: null } }));
}

// No order may be left claimed by someone who can no longer open it. The one rule for the remove buttons and for Undo.
async function openOrderRefusal(personId: string): Promise<string | null> {
  const claims = canRemoveFulfiller(await openClaimsOf(personId));
  return claims.ok ? null : claims.message;
}

// Undo can take the same roles away. A fulfiller goes only with no open order; a lead too, unless they stay a fulfiller or are an
// owner, who can still open their orders.
const undoRefusal: UndoCheck = async (person, before, after) => {
  const loses = (role: string): boolean => before.includes(role) && !after.includes(role);
  const isOwner = ownerEmails().some((email) => email.trim().toLowerCase() === person.email.toLowerCase());
  const strandsOrders = loses("fulfiller") || (loses(FULFILMENT_LEAD) && !after.includes("fulfiller") && !isOwner);
  return strandsOrders ? openOrderRefusal(person.id) : null;
};

export async function removeFulfillerAction(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  if (slackId) {
    const target = await getTeamRoleTarget(slackId);
    if (!target) return fail("That person isn't on the staff roster.");
    // Team & roles is the only place a fulfiller is removed now, so it keeps the Fulfillers page's rule.
    const refusal = await openOrderRefusal(target.id);
    if (refusal) return fail(refusal);
    await saveTeam(access, { slackId, name: target.displayName, update: (before) => before.filter((permission) => permission !== "fulfiller"), label: "fulfiller removed" });
  }
  redirect(await refererPath("/admins").then((path) => (path.startsWith("/fulfillers/") ? "/admins" : path)));
}

// ---- Moderators and fulfilment leads: one grant each, added and removed like a helper, and written to the team log ----

type DeskRole = { role: string; words: string };
const MODERATOR_ROLE: DeskRole = { role: MODERATOR, words: "moderator" };
const LEAD_ROLE: DeskRole = { role: FULFILMENT_LEAD, words: "fulfilment lead" };

async function addDeskRole(formData: FormData, grant: DeskRole): Promise<void> {
  await addToTeam(formData, {
    words: `a ${grant.words}`,
    back: "/admins",
    change: async (key) => ({
      name: peopleStore.admins.get(key)?.name ?? key,
      update: (before) => (before.includes(grant.role) ? [...before] : [...before, grant.role]),
      label: `${grant.words} added`,
    }),
  });
}

async function removeDeskRole(formData: FormData, grant: DeskRole): Promise<void> {
  const access = await requirePage("owner");
  const slackId = String(formData.get("slackId") ?? "").trim();
  if (slackId) {
    const target = await getTeamRoleTarget(slackId);
    if (!target) return fail("That person isn't on the staff roster.");
    // The fulfiller's rule (removeFulfillerAction) for a lead. One who stays a fulfiller or is an owner can still open their orders.
    if (grant === LEAD_ROLE && !target.permissions.includes("fulfiller") && !(await isOwnerTarget(slackId))) {
      const refusal = await openOrderRefusal(target.id);
      if (refusal) return fail(refusal);
    }
    await saveTeam(access, {
      slackId,
      name: target.displayName,
      update: (before) => before.filter((permission) => permission !== grant.role),
      label: `${grant.words} removed`,
    });
  }
  await stay("/admins");
}

export async function addModerator(formData: FormData): Promise<void> {
  await addDeskRole(formData, MODERATOR_ROLE);
}

export async function removeModerator(formData: FormData): Promise<void> {
  await removeDeskRole(formData, MODERATOR_ROLE);
}

export async function addFulfilmentLead(formData: FormData): Promise<void> {
  await addDeskRole(formData, LEAD_ROLE);
}

export async function removeFulfilmentLead(formData: FormData): Promise<void> {
  await removeDeskRole(formData, LEAD_ROLE);
}

export async function undoTeamChange(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const row = sampleStaffEnabled() && /^\d+$/.test(id) ? peopleStore.log.find((entry) => String(entry.id) === id) : undefined;
  const auditId = row?.audit_id ?? (!sampleStaffEnabled() || !/^\d+$/.test(id) ? id : null);
  if (auditId) {
    const undone = await undoPersistedTeamRoleChange(auditId, access.session.personId, undoRefusal).catch((error: unknown) => {
      if (error instanceof TeamChangeRefused) return error;
      throw error;
    });
    if (undone instanceof TeamChangeRefused) return fail(undone.message);
    if (!undone) return fail("That team change is missing or has already been undone.");
    rememberTeamChange(access, {
      slackId: undone.handle ?? undone.slackId ?? undone.id,
      name: undone.displayName,
      label: "undo",
      before: undone.before,
      after: undone.after,
      reason: `Undo team role change ${auditId}`,
    }, undone);
    await stay("/admins");
  }
  if (!row?.slack_id) return fail("That team change is missing.");
  await saveTeam(access, { slackId: row.slack_id, name: row.name, permissions: row.before, label: "undo" });
  await stay("/admins");
}

// ---- Projects ----

const projectId = (formData: FormData): number => Number(formData.get("projectId") ?? 0);
const projectPage = (id: number): string => `/projects/${id}`;
const known = (id: number): boolean => PROJECTS.some((row) => row.id === id);
// Archive, reject, restore and send back on a real ship are the platform's (desk-extras.ts and review-actions.ts): they check the
// person, the ship and the reason again, do the work and write the audit row.
async function realStaffAction(
  id: number,
  formData: FormData,
  action: (previous: FormState, fields: FormData) => Promise<FormState>,
  extra: Record<string, string> = {},
): Promise<never> {
  const fd = new FormData();
  fd.set("ship", String(id));
  fd.set("reason", String(formData.get("reason") ?? ""));
  for (const [key, value] of Object.entries(extra)) fd.set(key, value);
  const result = await action({ status: "idle" }, fd);
  if (result.status === "idle") return redirect(projectPage(id));
  return redirect(withNotice(projectPage(id), result.status === "error" ? "error" : "ok", result.message));
}

export async function archiveProject(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = projectId(formData);
  const archived = formData.get("unarchive") === "1" ? "0" : "1";
  if (isRealId(id)) return realStaffAction(id, formData, setProjectArchived, { archived });
  refuseProductionSampleWrite(projectPage(id));
  if (!id || !known(id)) return;
  patchProject(id, { archived_at: archived === "0" ? null : iso(0) });
  redirect(projectPage(id));
}

export async function rejectProject(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const id = projectId(formData);
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (isRealId(id)) return realStaffAction(id, formData, setProjectRejected, { rejected: "1" });
  refuseProductionSampleWrite(projectPage(id));
  if (!id || !known(id)) return;
  if (!reason) redirect(withNotice(projectPage(id), "error", "A reason is required to reject a project."));
  patchProject(id, { rejected_at: iso(0), reject_reason: reason, reject_by: actor(access) });
  redirect(projectPage(id));
}

export async function unrejectProject(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = projectId(formData);
  if (isRealId(id)) return realStaffAction(id, formData, setProjectRejected, { rejected: "0" });
  refuseProductionSampleWrite(projectPage(id));
  if (!id || !known(id)) return;
  patchProject(id, { rejected_at: null, reject_reason: "", reject_by: "" });
  redirect(projectPage(id));
}

export async function unbanProject(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = projectId(formData);
  if (isRealId(id)) {
    const fd = new FormData();
    fd.set("ship", String(id));
    fd.set("reason", String(formData.get("reason") ?? ""));
    const result = await liftProjectBan({ status: "idle" }, fd);
    if (result.status === "idle") return redirect(projectPage(id));
    return redirect(withNotice(projectPage(id), result.status === "error" ? "error" : "ok", result.message));
  }
  refuseProductionSampleWrite(projectPage(id));
  if (!id || !known(id)) return;
  patchProject(id, { banned_at: null, ban_reason: "", ban_by: "" });
  redirect(projectPage(id));
}

export async function reReviewProject(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = projectId(formData);
  if (isRealId(id)) return realStaffAction(id, formData, sendBackToReview);
  refuseProductionSampleWrite(projectPage(id));
  const row = PROJECTS.find((p) => p.id === id);
  if (!row) return;
  const status = store.overrides.get(id)?.status ?? row.status;
  if (status === "approved" || status === "needs_changes")
    patchProject(id, { status: "shipped", review_note: "", review_note_by: "", approved_hours: null, reviewing_by: "", reviewing_at: null });
  redirect(projectPage(id));
}

// A real ship's correction is the platform's (lib/platform/review-actions.ts correctApprovedHours): it checks the person and the
// ship again, moves the Ore through the ledger and writes the audit row. A team ship sends one hours_<personId> box per person.
async function correctRealHours(id: number, formData: FormData): Promise<never> {
  const fd = new FormData();
  fd.set("ship", String(id));
  for (const [key, value] of formData) if (key === "hours" || key === "reason" || key.startsWith("hours_")) fd.set(key, String(value));
  const result = await correctApprovedHours({ status: "idle" }, fd);
  if (result.status === "idle") return redirect(projectPage(id));
  return redirect(withNotice(projectPage(id), result.status === "error" ? "error" : "ok", result.message));
}

export async function deflateProjectHours(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const id = projectId(formData);
  if (isRealId(id)) return correctRealHours(id, formData);
  refuseProductionSampleWrite(projectPage(id));
  if (!id || !known(id)) return;
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  if (!reason) redirect(withNotice(projectPage(id), "error", "A reason is required to change hours."));
  const raw = String(formData.get("hours_owner") ?? "").trim();
  if (raw) {
    const hours = Math.round(Number(raw) * 10) / 10;
    if (!Number.isFinite(hours) || hours < 0) redirect(withNotice(projectPage(id), "error", "Hours must be a number of 0 or more."));
    patchProject(id, { approved_hours: hours, deflation_reason: reason, hours_deflated_at: iso(0), hours_deflated_by: actor(access) });
  }
  redirect(projectPage(id));
}

// ---- Builders (route /players) ----

const BAN_DAYS = [1, 7, 30, 0] as const;
const MASS_LIFT_REASON = "Lifted from the builders list.";
const PAGE_LIFT_REASON = "Lifted from the builder's page.";
const BANS_LIFT_REASON = "Lifted from the Bans page.";

// Where a builder action is written. A builder with a Person row is written to the database through the moderation data layer, which
// checks the rule and writes the audit row. A sample builder (u-<handle>) with no Person row stays in the sample store, in development
// only. Without a database in production, nothing is written and the action says so.
type BuilderTarget =
  | { kind: "db"; personId: string; access: ReviewerAccess; actorId: string }
  | { kind: "sample" }
  | { kind: "none"; message: string };

async function builderTarget(userId: string): Promise<BuilderTarget> {
  if (databaseConfigured()) {
    const handle = userId.replace(/^u-/, "");
    const person = await db().person.findFirst({ where: { OR: [{ id: userId }, { handle }] }, select: { id: true } });
    if (person) {
      const viewer = await readViewer();
      if (!viewer?.access) return { kind: "none", message: "Sign in again to make this change." };
      return { kind: "db", personId: person.id, access: viewer.access, actorId: viewer.id };
    }
  }
  if (process.env.NODE_ENV === "development") return { kind: "sample" };
  return { kind: "none", message: "That builder has no account here, so nothing was saved." };
}

// Proposes a ban for one builder. Returns an error text, or null when the proposal was made. Shared by the single form and the mass action.
// The sample branch (development, sample builders only) reads the sample store; the database branch checks the same rules in the data layer.
async function propose(access: AdminAccess, userId: string, reason: string, days: number): Promise<string | null> {
  if (!reason) return "A ban reason is required.";
  if (!(BAN_DAYS as readonly number[]).includes(days)) return "Pick 1 day, 7 days, 30 days or permanent.";
  const target = await builderTarget(userId);
  if (target.kind === "none") return target.message;
  if (target.kind === "db") {
    // Permanent is 0 here and null in the data layer. The owner check is made there too (ownerEmails()).
    const result = await live.proposeBan({
      access: target.access,
      actorId: target.actorId,
      subjectId: target.personId,
      ownerEmails: ownerEmails(),
      reason,
      days: days || null,
    });
    return result.ok ? null : result.message;
  }
  const now = Date.now();
  if (allBans().some((b) => b.user_id === userId && !b.lifted_at && (!b.expires_at || Date.parse(b.expires_at) > now))) return "This builder is already banned.";
  if (allProposals().some((p) => p.user_id === userId && p.status === "pending")) return "A ban for this builder is already waiting for an owner.";
  const id = nextModerationId();
  const handle = userId.replace(/^u-/, "");
  changes.proposed.unshift({
    id,
    user_id: userId,
    reason,
    days,
    proposed_by: access.session.slackId,
    status: "pending",
    decided_by: null,
    decided_at: null,
    ban_id: null,
    created_at: iso(0),
    users: { id: userId, display_name: handle, real_name: "" },
  });
  changes.log.unshift({
    id: id * 10 + 2,
    user_id: userId,
    action: "propose",
    detail: `${banLength(days)}, ${reason}`,
    actor: access.session.slackId,
    created_at: iso(0),
    player_name: handle,
  });
  return null;
}

// Lifts every open ban on one builder. Returns how many were lifted (0 when there were none), or an error text.
async function lift(access: AdminAccess, userId: string, reason: string): Promise<{ lifted: number; message?: string }> {
  const target = await builderTarget(userId);
  if (target.kind === "none") return { lifted: 0, message: target.message };
  if (target.kind === "db") {
    const result = await live.liftBans({ access: target.access, actorId: target.actorId, personId: target.personId, reason });
    return result.ok ? { lifted: result.lifted } : { lifted: 0, message: result.message };
  }
  const now = iso(0);
  let lifted = 0;
  for (const ban of allBans()) {
    if (ban.user_id !== userId || ban.lifted_at) continue;
    if (ban.expires_at && Date.parse(ban.expires_at) <= Date.now()) continue;
    changes.lifted.set(ban.id, now);
    lifted += 1;
  }
  if (lifted > 0)
    changes.log.unshift({
      id: nextModerationId() * 10 + 1,
      user_id: userId,
      action: "unban",
      detail: lifted === 1 ? "Ban lifted" : `${lifted} bans lifted`,
      actor: access.session.slackId,
      created_at: now,
      player_name: userId.replace(/^u-/, ""),
    });
  return { lifted };
}

// Records a warning on a builder's record (a violation in the database, under the rule picked). Returns an error text, or null.
async function warn(access: AdminAccess, userId: string, text: string, kind: string = "Other"): Promise<string | null> {
  if (!isRuleKind(kind)) return "Pick the rule this breaks.";
  const target = await builderTarget(userId);
  if (target.kind === "none") return target.message;
  if (target.kind === "db") {
    const result = await live.recordViolation({ access: target.access, actorId: target.actorId, personId: target.personId, kind, note: text });
    return result.ok ? null : result.message;
  }
  changes.log.unshift({
    id: nextModerationId() * 10 + 3,
    user_id: userId,
    action: "warn",
    detail: kind === "Other" ? text : `${kind}: ${text}`,
    actor: access.session.slackId,
    created_at: iso(0),
    player_name: userId.replace(/^u-/, ""),
  });
  return null;
}

const WARN_DEFAULT = "A friendly heads-up: please keep to the LOADOUT community rules. Be kind, ship your own work, and keep it safe.";

// The names behind a mass action's ids, so a refusal says who it is about.
async function builderNames(ids: readonly string[]): Promise<Map<string, string>> {
  const names = new Map(ids.map((id) => [id, id.replace(/^u-/, "")]));
  if (!databaseConfigured()) return names;
  const rows = await db().person.findMany({ where: { OR: [{ id: { in: [...ids] } }, { handle: { in: ids.map((id) => id.replace(/^u-/, "")) } }] }, select: { id: true, handle: true, displayName: true } });
  for (const id of ids) {
    const row = rows.find((person) => person.id === id || person.handle === id.replace(/^u-/, ""));
    if (row) names.set(id, row.displayName);
  }
  return names;
}

// "Sam (This builder is already banned.), and 2 more": the first reasons in the words the check gave.
function refusals(failed: readonly { name: string; reason: string }[]): string {
  const shown = failed.slice(0, 3).map((item) => `${item.name}: ${item.reason}`).join(" ");
  return failed.length > 3 ? `${shown} And ${failed.length - 3} more.` : shown;
}

export async function massPlayerAction(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const action = String(formData.get("massAction") ?? "");
  if (!["warn", "notify", "ban", "unban"].includes(action)) return;
  const back = safeRedirectPath(formData.get("back"), "/players");
  const ids = [...new Set(formData.getAll("userIds").map(String).filter(Boolean))];
  const message = String(formData.get("message") ?? "").trim().slice(0, 1000);
  const days = Number(formData.get("days") ?? 0);
  const bounce = (text: string): never => redirect(withNotice(back, "error", text));
  if (ids.length === 0) bounce("Select at least one builder first.");
  if (ids.length > 100) bounce("Mass actions are capped at 100 builders at a time.");
  if (action === "ban" && !message) bounce("A ban reason is required.");
  if (action === "notify" && !message) bounce("A message is required to notify builders.");
  const plural = (n: number) => `${n} builder${n === 1 ? "" : "s"}`;
  if (action === "ban" || action === "unban" || action === "warn") {
    const names = await builderNames(ids);
    const failed: { name: string; reason: string }[] = [];
    let done = 0;
    for (const id of ids) {
      let problem: string | null = null;
      if (action === "ban") problem = await propose(access, id, message, days);
      else if (action === "warn") problem = await warn(access, id, message || WARN_DEFAULT, String(formData.get("kind") || "Other"));
      else {
        const result = await lift(access, id, MASS_LIFT_REASON);
        problem = result.lifted > 0 ? null : (result.message ?? "No active ban.");
      }
      if (problem) failed.push({ name: names.get(id) ?? id, reason: problem });
      else done += 1;
    }
    const lead =
      action === "ban" ? `Proposed a ban for ${plural(done)}. A different owner confirms each one on Bans.`
      : action === "warn" ? `Warned ${plural(done)}.`
      : `Lifted bans for ${plural(done)}.`;
    const tail = failed.length > 0 ? ` Skipped ${failed.length}. ${refusals(failed)}` : "";
    redirect(withNotice(back, done === 0 ? "error" : "done", `${lead}${tail}`));
  }
  // Notify: MassActionButton has asked for confirmation with the count before this runs.
  if (!databaseConfigured()) bounce("The database is not connected here, so nothing was sent.");
  const recipients = await findRecipients(ids);
  if (recipients.length === 0) bounce("None of those builders has an account here, so nothing was sent.");
  const title = String(formData.get("title") ?? "").trim().slice(0, 100) || "Message from the LOADOUT team";
  const result = await sendStaffMessage({ actorId: access.session.personId, recipients, title, body: message });
  if (!result.ok) return bounce(result.message);
  redirect(withNotice(back, "done", `Notified ${plural(result.count)}; ${result.dms} Slack messages queued.`));
}

export async function updatePlayerInfo(formData: FormData): Promise<void> {
  await requirePage("owner");
  const userId = String(formData.get("userId") ?? "");
  const displayName = String(formData.get("displayName") ?? "").trim().slice(0, 60);
  if (!userId) return;
  if (!displayName) redirect(withNotice(`/players/${userId}`, "error", "The display name can't be empty."));
  // Only a sample builder is edited here. A real account's name and email come from the account itself, so nothing is written for one.
  if (!playerById(userId)) redirect(withNotice(`/players/${userId}`, "error", ACCOUNT_READ_ONLY));
  refuseProductionSampleWrite(`/players/${userId}`);
  playerEdits.set(userId, {
    display_name: displayName,
    email: String(formData.get("email") ?? "").trim().slice(0, 200) || null,
  });
  await stay(`/players/${userId}`);
}

// Nothing is erased: the account stays, and the page says so. A real account is not offered the form at all; a posted one gets the same answer.
export async function deletePlayerAccount(formData: FormData): Promise<void> {
  await requirePage("owner");
  const userId = String(formData.get("userId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!userId) return;
  if (!reason) redirect(withNotice(`/players/${userId}`, "error", "A reason is required."));
  if (!playerById(userId)) redirect(withNotice(`/players/${userId}`, "error", "Erasing an account is not available from this site yet."));
  redirect(withNotice("/players", "done", `Sample data. Nothing was erased.`));
}

// ---- Player and idea moderation (the forms in app/_components/Moderate.tsx) ----
// They write into the moderation and content in-memory stores, so a ban shows on the Bans page and a removed idea on Ideas.

// Moderators warn and propose bans from the report and violation pages; owners do it from the Builders page as well.
export async function warnPlayer(formData: FormData): Promise<void> {
  const access = await requirePage("moderator");
  const userId = String(formData.get("userId") ?? "");
  const text = String(formData.get("message") ?? "").trim().slice(0, 1000) || WARN_DEFAULT;
  if (!userId) return;
  const problem = await warn(access, userId, text, String(formData.get("kind") || "Other"));
  if (problem) await fail(problem, `/players/${userId}`);
  redirect(withNotice(await refererClean(`/players/${userId}`), "ok", "Warning recorded. It shows on the builder's page."));
}

// A ban is proposed here, never made: a different owner confirms it on the Bans page (Proposed).
export async function proposeBan(formData: FormData): Promise<void> {
  const access = await requirePage("moderator");
  const userId = String(formData.get("userId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  const days = Number(formData.get("days") ?? 0);
  if (!userId) return;
  const problem = await propose(access, userId, reason, days);
  if (problem) await fail(problem, `/players/${userId}`);
  redirect(withNotice(await refererClean(`/players/${userId}`), "ok", "Ban proposed. A different owner confirms it on Bans, under Proposed."));
}

export async function liftBan(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const userId = String(formData.get("userId") ?? "");
  if (!userId) return;
  const typed = String(formData.get("reason") ?? "").trim().slice(0, 500);
  const result = await lift(access, userId, typed || (formData.get("from") === "bans" ? BANS_LIFT_REASON : PAGE_LIFT_REASON));
  if (result.message) await fail(result.message, `/players/${userId}`);
  redirect(withNotice(await refererClean(`/players/${userId}`), "ok", "Ban lifted."));
}

// Sample records are a local exercise, so production never acts on one: the result is a visible refusal, not a silent success.
function refuseProductionSampleWrite(returnTo: string): void {
  const message = sampleActionRefusal();
  if (message) redirect(withNotice(returnTo, "error", message));
}

// A real idea (a database id) is removed or restored for every builder; a numeric id is one of the sample posts.
const isSampleIdea = (id: string): boolean => /^\d*$/.test(id);

export async function banIdea(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const key = String(formData.get("ideaId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  const returnTo = safeRedirectPath(formData.get("returnTo"), "/ideas");
  if (!isSampleIdea(key) && databaseConfigured()) {
    const result = await removeIdea(access.session.personId, key, reason);
    redirect(result.ok ? returnTo : withNotice(returnTo, "error", result.message));
  }
  const ideaId = Number(key);
  refuseProductionSampleWrite(returnTo);
  if (!ideaId) return;
  if (!reason) redirect(withNotice(returnTo, "error", "A reason is required to remove an idea."));
  const idea = content.ideas.find((row) => row.id === ideaId);
  if (idea) Object.assign(idea, { banned_at: iso(0), ban_reason: reason, ban_by: actor(access) });
  redirect(returnTo);
}

export async function unbanIdea(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const key = String(formData.get("ideaId") ?? "").trim();
  if (!isSampleIdea(key) && databaseConfigured()) {
    const result = await restoreIdea(access.session.personId, key);
    redirect(result.ok ? "/ideas" : withNotice("/ideas", "error", result.message));
  }
  const ideaId = Number(key);
  refuseProductionSampleWrite("/ideas");
  if (!ideaId) return;
  const idea = content.ideas.find((row) => row.id === ideaId);
  if (idea) Object.assign(idea, { banned_at: null, ban_reason: "", ban_by: "" });
  redirect(await refererClean("/ideas"));
}
