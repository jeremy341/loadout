import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { BRAND, PROGRAM } from "../config.js";
import { botIdentity } from "../slack/identity.js";
import { db, dbEnabled } from "../db/client.js";
import { audit } from "../audit.js";

// A private welcome DM for someone joining the main LOADOUT channel.
//
// Rewritten from scratch against §4, not ported. The original was 100% Pixl
// (pixl.hackclub.com URLs, two hardcoded channel IDs, three custom emoji, "/pixl-
// help", "i'm pixo") and it promised a game that had a launch date. This one says
// nothing that could age badly, which matters more than usual: a DM sent today is
// re-read in three months by someone deciding whether to trust the bot.
//
// What it may state, and only these: LOADOUT has not opened, there is no start
// date, RSVP does not reserve anything, the docs are a draft, ask for an answer
// you can check. That is §4.6's required content, and it must not drift.
//
// §7.4: the public "X joined" announcement is **not** implemented for a program
// whose audience is minors. Join events are recorded for the counter only.

function welcomeText(): string {
  const help = runtime.helpChannel ? `<#${runtime.helpChannel}>` : `#${PROGRAM.helpChannelName}`;
  return [
    `Welcome to ${PROGRAM.name}.`,
    "",
    `I'm ${BRAND.name}, a bot built by the team. I answer from the docs and cite the exact section, so you can check me.`,
    "",
    `• Docs: ${PROGRAM.docs}`,
    `• What is settled and what is not: ${PROGRAM.docs}/eligibility#where-things-stand`,
    `• Ask me anything with /hannes-ask, or ping me in ${help}`,
    "",
    `One thing worth knowing up front: ${PROGRAM.name} hasn't opened, and there's no start date. RSVPing gets you updates, it doesn't reserve a prize.`,
    "",
    `Every rule I quote is marked draft, so expect the numbers to move. If I ever state something the docs don't, tell me and I'll say so.`,
  ].join("\n");
}

export async function sendWelcomeDM(userId: string): Promise<boolean> {
  try {
    const im = await app.client.conversations.open({ users: userId });
    const channel = im.channel?.id;
    if (!channel) return false;
    await app.client.chat.postMessage({ channel, text: welcomeText(), unfurl_links: false, unfurl_media: false });
    return true;
  } catch (e) {
    // A blocked DM (user has them off) is normal, not an incident.
    console.warn("[welcome] DM failed:", (e as Error).message);
    return false;
  }
}

app.event("member_joined_channel", async ({ event }) => {
  if (event.user === botIdentity.userId) return;

  // Welcome DMs are opt-in per channel: only the configured main channel, so a
  // bot never messages someone who joined a private or unrelated channel.
  if (!runtime.welcomeChannel || event.channel !== runtime.welcomeChannel) return;

  // One welcome per person, forever — not per channel join. A builder who leaves
  // and comes back a month later should not get the same speech again.
  if (dbEnabled()) {
    try {
      const { data } = await db()
        .from("hannes_member_joins")
        .select("welcomed_at")
        .eq("slack_user_id", event.user)
        .maybeSingle();
      if (data?.welcomed_at) return;
    } catch (e) {
      console.warn("[welcome] join lookup failed:", (e as Error).message);
    }
  }

  const sent = await sendWelcomeDM(event.user);
  if (dbEnabled()) {
    await db()
      .from("hannes_member_joins")
      .upsert(
        {
          slack_user_id: event.user,
          channel_id: event.channel,
          joined_at: new Date().toISOString(),
          welcomed_at: sent ? new Date().toISOString() : null,
        },
        { onConflict: "slack_user_id" },
      )
      .then(() => undefined)
      .catch((e: Error) => console.warn("[welcome] join record failed:", e.message));
  }
  void audit({ action: "welcome_dm", slackId: event.user, target: event.channel, result: sent ? "ok" : "error" }, false);
});
