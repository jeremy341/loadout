import { db } from "../lib/platform/db";
import { backfillMayApply, parseBackfillArgs } from "../lib/platform/bot/channel-invites";
import { runChannelInviteBackfill } from "../lib/platform/bot/channel-invites-data";

// Backfills missed main and review channel invites for eligible people. A dry run predicts the queue outcomes.
// Apply requeues permanently failed invites. Output is counts only unless --list is passed.
// Run with: bun run scripts/backfill-channel-invites.ts <main|review> [--apply] [--list]
const parsed = parseBackfillArgs(process.argv.slice(2));
if (!parsed.ok) {
  console.error(parsed.message);
  process.exit(2);
}
const gate = backfillMayApply(parsed.value);
if (!gate.ok) {
  console.error(gate.message);
  process.exit(1);
}

const { channel, apply } = parsed.value;
try {
  const { counts, listed } = await runChannelInviteBackfill(parsed.value);
  const queued = apply ? `queued ${counts.queued}` : `would queue ${counts.wouldQueue}`;
  console.log(`${channel} invites: ${queued}, already queued or sent ${counts.already}, skipped ${counts.skipped}, failed ${counts.failed}`);
  for (const { slackId, outcome } of listed) console.log(`${slackId} ${outcome}`);
  if (counts.failed > 0) process.exitCode = 1;
} catch {
  console.error("Could not read the channel invite backfill candidates.");
  process.exitCode = 1;
} finally {
  if (process.env.DATABASE_URL) await db().$disconnect();
}
