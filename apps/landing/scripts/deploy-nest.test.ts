import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pgEnvironment, staleDumps } from "./backup-database.mjs";

const deployScript = readFileSync(join(import.meta.dir, "deploy-nest.sh"), "utf8");
const cronRunner = readFileSync(join(import.meta.dir, "run-cron-job.sh"), "utf8");
const workflow = readFileSync(resolve(import.meta.dir, "../../../.github/workflows/deploy-nest.yml"), "utf8");

const releaseSha = "a".repeat(40);

// The shell of the workflow's "Deploy and verify" step, as the runner gets it.
function deployStep(): string {
  const step = workflow.slice(workflow.indexOf("- name: Deploy and verify"));
  return step.slice(step.indexOf("run: |\n") + "run: |\n".length).replace(/^ {10}/gm, "");
}

// Runs that step with a stand-in ssh. The first call is the deploy, which reports success and exits 255. Each later call is a
// confirmation and does what `answers` says for it: "drop" (exit 255, nothing printed), "lost-status" (the line arrives, then
// exit 255) or "ok".
function runDeployStep(answers: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "deploy-step-"));
  const stubs = {
    ssh: `#!/usr/bin/env bash
cat >/dev/null
n=$(cat "${dir}/calls" 2>/dev/null || echo 0); echo $((n + 1)) > "${dir}/calls"
if [ "$n" -eq 0 ]; then echo "Deployed ${releaseSha} from /srv/loadout"; exit 255; fi
answers=(${answers.join(" ")})
case "\${answers[$((n - 1))]:-drop}" in
  ok) echo "Confirmed ${releaseSha}" ;;
  lost-status) echo "Confirmed ${releaseSha}"; exit 255 ;;
  *) exit 255 ;;
esac
`,
    sleep: "#!/usr/bin/env bash\n",
  };
  try {
    for (const [name, body] of Object.entries(stubs)) {
      writeFileSync(join(dir, name), body);
      chmodSync(join(dir, name), 0o755);
    }
    const result = Bun.spawnSync(["bash", "-c", deployStep()], {
      cwd: resolve(import.meta.dir, "../../.."),
      env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, RUNNER_TEMP: dir, RELEASE_SHA: releaseSha, NEST_HOST: "host", NEST_USER: "user" },
    });
    return { code: result.exitCode, output: result.stdout.toString(), confirmations: Number(readFileSync(join(dir, "calls"), "utf8")) - 1 };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("Nest release deployment contract", () => {
  // The target host is Linux; this exercises the streamed deploy with a disposable fixture.
  const linuxTest = process.platform === "linux" ? test : test.skip;
  linuxTest("prunes successfully verified releases without touching live data", () => {
    const result = Bun.spawnSync(["bash", join(import.meta.dir, "deploy-nest-retention.test.sh")]);
    if (result.exitCode !== 0) throw new Error(result.stdout.toString() + result.stderr.toString());
  }, 120_000);

  test("looks for the host's tools where the host keeps them, and backs up before migrating", () => {
    expect(deployScript).toContain('TOOL_PATH="${LOADOUT_TOOL_PATH-/root/.bun/bin:/opt/node24/bin}"');
    const backup = deployScript.indexOf('node "$APP_DIR/scripts/backup-database.mjs"');
    expect(backup).toBeGreaterThan(0);
    expect(backup).toBeLessThan(deployScript.indexOf("./node_modules/.bin/prisma migrate deploy"));
  });

  test("hands pg_dump the connection in variables, without Prisma's own settings", () => {
    expect(pgEnvironment("postgresql://app:p%40ss@db.internal:5433/loadout?schema=public&sslmode=require&connection_limit=5")).toEqual({
      PGHOST: "db.internal", PGPORT: "5433", PGUSER: "app", PGPASSWORD: "p@ss", PGDATABASE: "loadout", PGSSLMODE: "require",
    });
    expect(pgEnvironment("postgres://app@localhost/loadout?host=/var/run/postgresql").PGHOST).toBe("/var/run/postgresql");
    expect(() => pgEnvironment("fixture")).toThrow();
  });

  test("keeps the newest 7 dumps, none older than 30 days, and never drops the one just written", () => {
    const dump = (day: string) => `loadout-${day}T000000000Z-abc.dump`;
    const now = new Date("2026-03-31T00:00:00.000Z");
    const recent = [20, 21, 22, 23, 24, 25, 26, 27].map((d) => dump(`202603${d}`));
    expect(staleDumps([...recent, "notes.txt"], recent.at(-1), now)).toEqual([recent[0]]);
    expect(staleDumps([dump("20260228"), dump("20260302"), recent[0]!], recent[0], now)).toEqual([dump("20260228")]);
    expect(staleDumps([dump("20250101")], dump("20250101"), now)).toEqual([]);
  });

  test("carries on with a warning on a host without pg_dump", () => {
    const script = join(import.meta.dir, "backup-database.mjs");
    const result = Bun.spawnSync([Bun.which("node")!, script, "/nonexistent/never-made", "abc"], { env: { PATH: "/nonexistent" } });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain("pg_dump is not installed");
  });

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

  test("refuses a release that runs erasure without a ban hash key of 32 characters or more, and never prints it", () => {
    const start = deployScript.indexOf("require_release_config() {");
    const check = deployScript.slice(start, deployScript.indexOf("\n}\n", start) + 3);
    const run = (key: string, erasure = "1") => {
      const names = ["DATABASE_URL", "HCA_CLIENT_ID", "HCA_CLIENT_SECRET", "HCA_REDIRECT_URI", "CRON_SECRET", "LOADOUT_REVIEW_HOST", "NEXT_PUBLIC_LOADOUT_SITE_URL"];
      const env = { ...process.env, ...Object.fromEntries(names.map((name) => [name, "fixture"])), LOADOUT_TRUST_PROXY: "true", LOADOUT_BAN_HASH_KEY: key, LOADOUT_ERASURE_JOB_ENABLED: erasure };
      const result = Bun.spawnSync(["bash", "-c", `${check}require_release_config`], { env });
      return { code: result.exitCode, output: result.stdout.toString() + result.stderr.toString() };
    };

    expect(run("k".repeat(32)).code).toBe(0);
    expect(run("", "").code).toBe(0);
    for (const short of ["", "s".repeat(31), `   ${"s".repeat(20)}            `]) {
      const refused = run(short);
      expect(refused.code).toBe(1);
      expect(refused.output).toContain("LOADOUT_BAN_HASH_KEY");
      expect(refused.output).not.toContain("sssss");
    }
    const example = readFileSync(join(import.meta.dir, "../.env.example"), "utf8");
    expect(example).toMatch(/^LOADOUT_BAN_HASH_KEY=\r?$/m);
  });

  test("installs authenticated fraud schedules and logs disabled services as successful skips", () => {
    for (const job of ["fraud-precheck", "fraud-robert-sync", "auto-tidy", "airbridge-sync"]) {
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

  // Bash and the stand-in ssh need a Unix shell.
  const shellTest = process.platform === "linux" ? test : test.skip;
  shellTest("asks again when the confirming connection drops, and believes the host's line over the exit status", () => {
    const retried = runDeployStep(["drop", "drop", "ok"]);
    expect(retried.code).toBe(0);
    expect(retried.confirmations).toBe(3);
    expect(runDeployStep(["lost-status"]).code).toBe(0);
    const never = runDeployStep([]);
    expect(never.code).toBe(1);
    expect(never.confirmations).toBe(5);
    expect(never.output).toContain("could not be confirmed");
  });

  test("ships the runtime Docs corpus and checks the built artifact", () => {
    expect(workflow).toContain("scripts/check-nest-artifact.ts");
    expect(workflow).toContain("apps/landing content/docs node_modules package.json bun.lock");
  });
});
