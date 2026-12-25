// Runs one scheduled platform job from a scheduler such as an Orchard Job, the way scripts/run-cron-job.sh does on Nest: one
// authenticated POST to the running site's cron endpoint. The job list and its schedules are in orchard-cron-jobs.json.
//
//   node scripts/container-cron.mjs <job-name>
//
// Reads CRON_SECRET, and LOADOUT_CRON_BASE_URL (the site's in-cluster address) or else NEXT_PUBLIC_LOADOUT_SITE_URL.
// Exits 1 on anything but a 2xx answer, so a job that failed or is still running shows as a failed run.
import { readFileSync } from "node:fs";

const jobs = JSON.parse(readFileSync(new URL("./orchard-cron-jobs.json", import.meta.url), "utf8"));
const job = process.argv[2];

function stop(code, message) {
  console.error(message);
  process.exit(code);
}

if (!jobs.some((entry) => entry.name === job)) stop(2, `usage: container-cron.mjs <${jobs.map((entry) => entry.name).join("|")}>`);
const secret = process.env.CRON_SECRET;
if (!secret) stop(2, "CRON_SECRET is not set; the cron endpoint refuses every request");
const base = process.env.LOADOUT_CRON_BASE_URL || process.env.NEXT_PUBLIC_LOADOUT_SITE_URL;
if (!base) stop(2, "Set LOADOUT_CRON_BASE_URL or NEXT_PUBLIC_LOADOUT_SITE_URL");

try {
  const response = await fetch(new URL(`/api/cron/${job}`, base), {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}` },
    // A redirect would drop the bearer, so it counts as a failure.
    redirect: "error",
    signal: AbortSignal.timeout(290_000),
  });
  console.log(`${job}: ${response.status} ${(await response.text()).slice(0, 500)}`);
  process.exit(response.ok ? 0 : 1);
} catch (error) {
  stop(1, `${job}: request failed (${error instanceof Error ? error.name : "unknown error"})`);
}
