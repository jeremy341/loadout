import { db } from "../lib/platform/db";
import { HACKATIME_CONSENT_VERSION } from "../lib/platform/hackatime/oauth";
import { localTestAccountsEnabled } from "../lib/platform/local-accounts";
import { seedRefusal } from "../lib/platform/seed-guard";

// Local development only, after `bun run db:seed:local`. Made-up Hackatime time for the test builder, so the project page has
// something to show. Set HACKATIME_LINK_ENABLED=on to try adding projects. The page labels it "Sample data".
const refusal = seedRefusal();
if (refusal || !localTestAccountsEnabled()) {
  console.error(refusal ?? "Set LOADOUT_LOCAL_TEST_ACCOUNTS=true to seed sample Hackatime time.");
  process.exit(1);
}

const { ownerId: personId, id: projectId } = await db().project.findUniqueOrThrow({ where: { id: "seed-mini-router" }, select: { id: true, ownerId: true } });
const link = { hackatimeUserId: "sample-builder", accessTokenEncrypted: "sample", consentedAt: new Date(), consentVersion: HACKATIME_CONSENT_VERSION, lastStatus: "ok" };
await db().hackatimeLink.upsert({ where: { personId }, create: { personId, ...link }, update: link });

const samples = [
  { name: "mini-router", hours: 6.4, projectId },
  { name: "router-config-cli", hours: 1.8, projectId },
  { name: "dotfiles", hours: 3.1, projectId: null },
  { name: "portfolio-site", hours: 0.9, projectId: null },
  { name: "advent-of-code", hours: 2.4, projectId: null },
  { name: "discord-bot", hours: 1.3, projectId: null },
  { name: "game-of-life", hours: 0.6, projectId: null },
  { name: "keyboard-firmware", hours: 4.2, projectId: null },
  { name: "weather-station", hours: 0.4, projectId: null },
];
for (const sample of samples) {
  const data = { totalSeconds: Math.round(sample.hours * 3600), projectId: sample.projectId };
  await db().hackatimeProject.upsert({ where: { personId_name: { personId, name: sample.name } }, create: { personId, name: sample.name, ...data }, update: data });
}
console.log(`Seeded ${samples.length} sample Hackatime projects.`);
await db().$disconnect();
