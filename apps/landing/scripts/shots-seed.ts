// Throwaway: one submitted ship with a made-up Hackatime account for the screenshot job.
import { writeFileSync } from "node:fs";
import { db } from "../lib/platform/db";
import { seedRefusal } from "../lib/platform/seed-guard";
import { encryptPII } from "../lib/platform/pii-crypto";
import { HACKATIME_CONSENT_VERSION } from "../lib/platform/hackatime/oauth";
const refusal = seedRefusal();
if (refusal) throw new Error(refusal);
const DAY = 86_400_000;
const today = Math.floor(Date.now() / DAY) * DAY;
const hours: Record<string, [number, number][]> = {
  "review-desk": [[30, 2.2], [29, 3.1], [27, 1.4], [26, 2.8], [24, 3.6], [23, 2.1], [21, 4.2], [20, 1.2], [18, 2.7], [16, 3.3], [15, 11.5], [13, 2.4], [11, 3.9], [10, 1.6], [8, 2.9], [6, 3.4], [5, 2.2], [3, 1.8], [2, 2.6]],
  "review-desk-docs": [[25, 1.1], [17, 0.8], [9, 1.5], [4, 0.7]],
};
const person = await db().person.create({ data: { email: "shots@example.test", displayName: "Sample Builder", handle: "sample-builder" } });
const project = await db().project.create({
  data: { ownerId: person.id, title: "Review desk (sample ship)", description: "A made-up ship for looking at the Hackatime tab.", track: "Tools", status: "submitted", createdAt: new Date(today - 32 * DAY), submittedAt: new Date(today - DAY), firstShippedAt: new Date(today - DAY), statusChangedAt: new Date(today - DAY) },
});
await db().hackatimeLink.create({ data: { personId: person.id, hackatimeUserId: "42", accessTokenEncrypted: encryptPII("sample"), consentedAt: new Date(), consentVersion: HACKATIME_CONSENT_VERSION, lastSyncAt: new Date(), lastStatus: "ok" } });
const spans: Record<string, { start_time: number; end_time: number }[]> = {};
for (const [name, rows] of Object.entries(hours)) {
  await db().hackatimeProject.create({ data: { personId: person.id, projectId: project.id, name } });
  spans[name] = [];
  for (const [ago, h] of rows) {
    const day = today - ago * DAY;
    await db().hoursDay.create({ data: { personId: person.id, hackatimeName: name, day: new Date(day), seconds: Math.round(h * 3600) } });
    const parts = Math.max(1, Math.round(h / 1.3));
    for (let i = 0; i < parts; i++) {
      const start = day / 1000 + 32_400 + i * 7_200;
      spans[name].push({ start_time: start, end_time: start + Math.min(7_100, (h * 3600) / parts) });
    }
  }
}
writeFileSync("/tmp/mock-spans.json", JSON.stringify({ spans }));
writeFileSync("/tmp/shot-ship", String(project.seq));
console.log("ship", project.seq);
await db().$disconnect();
