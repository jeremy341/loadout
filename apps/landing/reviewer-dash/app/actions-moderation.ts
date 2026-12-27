"use server";
// Server actions for the moderation pages: a ban proposal (confirm, overturn or withdraw), a report (action or dismiss) and the notify form.
// Same names and call shapes as Pixl's. The role is checked here (requirePage), then the rule: lib/platform/moderation-data.ts checks the
// gates from lib/platform/moderation-rules.ts and writes the row, the ban and the audit row in one transaction. The person is the
// signed-in Person (readViewer), never the sample handle.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePage } from "../lib/guard";
import { safeRedirectPath } from "../lib/safeUrl";
import { refererPath, withNotice } from "../lib/sample/referer";
import { databaseConfigured, db } from "@/lib/platform/db";
import * as live from "@/lib/platform/moderation-data";
import { ownerEmails, readViewer } from "@/lib/platform/session";
import { findRecipients, sendStaffMessage } from "@/lib/platform/staff-messages";
import { canDecide } from "@/lib/reviewer/moderation";
import { iso } from "../lib/sample/index";
import { allProposals, allReports, changes, knownPlayers, nextModerationId, type BanProposalRow } from "../lib/sample/moderation-data";
import { sampleActionRefusal } from "../lib/sample/availability";

const PROPOSED = "/bans?tab=proposed";
const NO_DATABASE = "The database is not connected here, so nothing was saved.";
const MISSING_PROPOSAL = "That ban proposal is sample data or was already decided. Nothing was saved.";

// Confirms (owner), overturns (a second-pass reviewer or an owner) or withdraws (the proposer) one proposal.
async function decideProposal(formData: FormData, decision: "confirm" | "overturn", role: "owner" | "staff"): Promise<void> {
  const access = await requirePage(role);
  const id = Number(formData.get("id") ?? 0);
  if (!id) return;
  const viewer = await readViewer();
  if (!viewer) redirect(withNotice(PROPOSED, "error", "Sign in again to decide this."));
  // A proposal on a sample builder has no Person row, so the database data layer cannot see it. Decide it in the same
  // in-memory store the Bans page reads, keeping the two-person rule: the proposer withdraws, someone else decides.
  // Sample mutations stay local; production preview records are refused before any write.
  const sample = allProposals().find((p) => p.id === id && p.status === "pending" && p.user_id.startsWith("u-"));
  const sampleRefusal = sample ? sampleActionRefusal() : null;
  if (sampleRefusal) redirect(withNotice(PROPOSED, "error", sampleRefusal));
  if (sample && process.env.NODE_ENV === "development") {
    const me = access.session.slackId;
    // Deciding someone else's proposal takes a reviewer or an owner; the proposer may always withdraw their own.
    if (decision === "overturn" && me !== sample.proposed_by && !(access.isOwner || access.isReviewer)) {
      redirect(withNotice(PROPOSED, "error", "Only the person who proposed this ban can withdraw it."));
    }
    if (decision === "confirm" && !canDecide({ proposedBy: sample.proposed_by }, me)) {
      redirect(withNotice(PROPOSED, "error", "A different owner has to confirm it."));
    }
    const by = access.session.name;
    const at = iso(0);
    const patch: Partial<BanProposalRow> = {
      status: decision === "confirm" ? "confirmed" : "rejected",
      decided_by: by,
      decided_at: at,
    };
    if (decision === "confirm") {
      const banId = nextModerationId();
      const days = sample.days > 0 ? sample.days : null;
      changes.bans.unshift({
        id: banId,
        user_id: sample.user_id,
        reason: sample.reason,
        banned_by: by,
        expires_at: days === null ? null : iso(-days * 24),
        lifted_at: null,
        created_at: at,
        users: sample.users,
      });
      patch.ban_id = banId;
    }
    changes.proposals.set(id, patch);
    // The ban row added above prints itself in the ban log (baseLog), so only a withdrawn or overturned proposal adds an
    // action row here, using the database path's vocabulary.
    if (decision === "overturn") {
      changes.log.unshift({
        id: nextModerationId(),
        user_id: sample.user_id,
        action: me === sample.proposed_by ? "withdraw" : "overturn",
        detail: `proposed by ${sample.proposed_by}`,
        actor: by,
        created_at: at,
        player_name: sample.users?.display_name ?? sample.user_id,
      });
    }
    revalidatePath("/", "layout");
    revalidatePath("/bans");
    return;
  }
  if (!databaseConfigured()) redirect(withNotice(PROPOSED, "error", NO_DATABASE));
  const result = await live.decideBanProposal({
    access: viewer.access,
    actorId: viewer.id,
    ownerEmails: ownerEmails(),
    proposalNumber: id,
    decision,
    note: String(formData.get("note") ?? ""),
  });
  if (!result.ok) {
    redirect(withNotice(PROPOSED, "error", result.missing && process.env.NODE_ENV === "development" ? MISSING_PROPOSAL : result.message));
  }
  revalidatePath("/", "layout");
  revalidatePath("/bans");
}

export async function confirmBanProposal(formData: FormData): Promise<void> {
  await decideProposal(formData, "confirm", "owner");
}

// Rejecting: the proposer withdraws their own proposal, anyone else overturns it. A moderator may propose a ban without being a
// reviewer, so any staff member gets this far and the data layer decides: withdraw for the proposer, a final reviewer or owner otherwise.
export async function rejectBanProposal(formData: FormData): Promise<void> {
  await decideProposal(formData, "overturn", "staff");
}

// Moderators and owners decide reports (gateDecideReport checks it again in the data layer).
export async function resolveReport(formData: FormData): Promise<void> {
  await requirePage("moderator");
  const id = Number(formData.get("id") ?? 0);
  if (!id) return;
  const back = `/reports/${id}`;
  const viewer = await readViewer();
  if (!viewer) redirect(withNotice(back, "error", "Sign in again to decide this."));
  const sample = allReports().some((row) => row.id === id && row.target_id.startsWith("u-"));
  const sampleRefusal = sample ? sampleActionRefusal() : null;
  if (sampleRefusal) redirect(withNotice(back, "error", sampleRefusal));
  if (!databaseConfigured()) redirect(withNotice(back, "error", NO_DATABASE));
  const dismissed = formData.get("action") === "dismiss";
  const result = await live.decideReport({
    access: viewer.access,
    actorId: viewer.id,
    reportNumber: id,
    to: dismissed ? "dismissed" : "actioned",
    note: String(formData.get("note") ?? ""),
  });
  if (!result.ok) redirect(withNotice(back, "error", result.message));
  revalidatePath("/reports");
  revalidatePath(`/reports/${id}`);
  redirect(withNotice(back, "ok", dismissed ? "Report dismissed." : "Report marked resolved."));
}

// The Notify page and the form on a builder's page. A send to everyone needs its tick box. The message goes to the in-app list and,
// for a linked Slack account, out as a DM from Hannes (lib/platform/staff-messages.ts has the limits and the audit row).
export async function sendNotification(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  const title = String(formData.get("title") ?? "").trim().slice(0, 100);
  const body = String(formData.get("body") ?? "").trim().slice(0, 500);
  const rawBackTo = String(formData.get("backTo") ?? "");
  const backTo = rawBackTo ? safeRedirectPath(rawBackTo, "/notify") : await refererPath("/notify");
  if (!title || !body) redirect(withNotice(backTo, "error", "Title and message are required."));
  const everyone = formData.get("audience") === "everyone";
  if (everyone && formData.get("confirm") !== "yes") redirect(withNotice(backTo, "error", "Tick the box to confirm a message to everyone. It was not sent."));
  if (!databaseConfigured()) redirect(withNotice(backTo, "error", "The database is not connected here, so the message was not sent."));
  let recipients: string[] | "everyone" = "everyone";
  if (!everyone) {
    const ref = String(formData.get("userId") ?? "").trim() || String(formData.get("playerName") ?? "").trim();
    recipients = await findRecipients(ref ? [ref] : []);
    if (recipients.length !== 1) redirect(withNotice(backTo, "error", "Pick one builder with an account here. The message was not sent."));
  }
  const result = await sendStaffMessage({ actorId: access.session.personId, recipients, title, body });
  if (!result.ok) redirect(withNotice(backTo, "error", result.message));
  redirect(withNotice(backTo, "ok", `Sent to ${result.count} ${result.count === 1 ? "person" : "people"}; ${result.dms} Slack ${result.dms === 1 ? "message" : "messages"} queued.`));
}

export interface PlayerHit {
  id: string;
  name: string;
}

// Typeahead for the notify page: find builders by handle or name so an owner picks one instead of guessing the spelling.
export async function searchPlayers(query: string): Promise<PlayerHit[]> {
  await requirePage("owner");
  const clean = query.replace(/[%_,()\\]/g, " ").trim().toLowerCase();
  if (clean.length < 2) return [];
  if (!databaseConfigured()) return knownPlayers().filter((p) => p.name.toLowerCase().includes(clean)).slice(0, 8);
  const rows = await db().person.findMany({
    where: { bannedAt: null, OR: [{ handle: { contains: clean, mode: "insensitive" } }, { displayName: { contains: clean, mode: "insensitive" } }] },
    select: { id: true, handle: true, displayName: true },
    orderBy: { displayName: "asc" },
    take: 8,
  });
  return rows.map((row) => ({ id: row.id, name: row.handle ?? row.displayName }));
}
