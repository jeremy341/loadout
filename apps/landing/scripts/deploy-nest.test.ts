import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const deployScript = readFileSync(join(import.meta.dir, "deploy-nest.sh"), "utf8");
const cronRunner = readFileSync(join(import.meta.dir, "run-cron-job.sh"), "utf8");
const workflow = readFileSync(resolve(import.meta.dir, "../../../.github/workflows/deploy-nest.yml"), "utf8");

describe("Nest release deployment contract", () => {
  // The target host is Linux; this exercises the streamed deploy with a disposable fixture.
  const linuxTest = process.platform === "linux" ? test : test.skip;
  linuxTest("prunes successfully verified releases without touching live data", () => {
    const result = Bun.spawnSync(["bash", join(import.meta.dir, "deploy-nest-retention.test.sh")]);
    if (result.exitCode !== 0) throw new Error(result.stdout.toString() + result.stderr.toString());
  }, 120_000);

  test("checks config, migrations, and candidate readiness before pointer or PM2 promotion", () => {
    const steps = [
      deployScript.indexOf("\nrequire_release_config\n"),
      deployScript.indexOf("./node_modules/.bin/prisma migrate deploy"),
      deployScript.indexOf('if ! preflight_candidate "$NEW_DIR"; then'),
      deployScript.indexOf('ln -sfn "$(readlink "$CURRENT_LINK")" "$PREVIOUS_LINK"'),
      deployScript.indexOf('ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"'),
      deployScript.indexOf('if start_and_verify "$NEW_DIR" "$READY_URL"; then'),
    ];
    expect(steps.every((step) => step >= 0)).toBe(true);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    expect(deployScript).toContain('export LOADOUT_PRECHECK="${LOADOUT_PRECHECK:-off}"');
    expect(deployScript).toContain("/api/health/ready");
  });

  test("installs authenticated fraud schedules and logs disabled services as successful skips", () => {
    for (const job of ["fraud-precheck", "fraud-robert-sync"]) {
      expect(deployScript).toContain(`run-cron-job.sh ${job} $SHARED_ENV`);
      expect(cronRunner).toContain(job);
    }
    expect(cronRunner).toContain('Authorization: Bearer $CRON_SECRET');
    expect(cronRunner).toContain("skipped: not configured");
  });

  test("treats an SSH 255 after success as deployed only once a new connection confirms the release", () => {
    expect(workflow).toContain('[ "$status" -ne 255 ]');
    expect(workflow).toContain('grep -q "^Deployed $RELEASE_SHA from "');
    expect(workflow).toContain("readlink -f /srv/loadout/current");
    expect(workflow).toContain("/api/health/ready");
  });

  test("ships the runtime Docs corpus and checks the built artifact", () => {
    expect(workflow).toContain("scripts/check-nest-artifact.ts");
    expect(workflow).toContain("apps/landing content/docs node_modules package.json bun.lock");
  });
});
