// Tells the owners (LOADOUT_OWNER_EMAILS) that a public verdict post will not appear: in the app and, by their own preference, as a
// Slack DM (the "team-message" kind). Server only. Never throws.
//
// API:
//   tellOwnersPostFailed({ key, code, href }) -> Promise<void>   key dedupes the notice; code is the short failure code
import { db } from "./db";
import { tellMany } from "./notices";
import { ownerEmails } from "./session";

export async function tellOwnersPostFailed(failure: { key: string; code: string; href: string | null }): Promise<void> {
  try {
    const emails = ownerEmails();
    if (emails.length === 0) return;
    const owners = await db().person.findMany({ where: { email: { in: emails, mode: "insensitive" } }, select: { id: true } });
    await tellMany(
      owners.map((owner) => owner.id),
      "team-message",
      {
        title: "A public approval post was not sent",
        body: `The review channel line for an approved project failed (${failure.code}). Check the channel id and that Hannes is in the channel. The approval itself is saved.`,
        href: failure.href?.startsWith("/dashboard/") ? failure.href : null,
      },
      `verdict-post-failed:${failure.key}`,
    );
  } catch {
    console.warn("review.verdict_post_notice_failed");
  }
}
