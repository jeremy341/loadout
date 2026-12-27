// The container image (apps/landing/Dockerfile) must keep the promises the Nest deploy makes. These tests compare the two.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JOB_NAMES } from "../lib/platform/jobs/registry";
import { envProblems, envWarnings, REQUIRED_NAMES } from "./container-env.mjs";
import cronJobs from "./orchard-cron-jobs.json";

const deployScript = readFileSync(join(import.meta.dir, "deploy-nest.sh"), "utf8");
const complete: Record<string, string> = { ...Object.fromEntries(REQUIRED_NAMES.map((name) => [name, "fixture"])), LOADOUT_TRUST_PROXY: "true" };

describe("container environment check", () => {
  test("requires exactly the names the Nest deploy requires", () => {
    const list = /\n {2}for name in ([A-Z_ ]+); do\n/.exec(deployScript)?.[1].split(" ");
    expect(REQUIRED_NAMES).toEqual(list as string[]);
    expect(envProblems(complete)).toEqual([]);
    for (const name of REQUIRED_NAMES) expect(envProblems({ ...complete, [name]: "" })).toEqual([`${name} is not set`]);
  });

  test("requires the proxy flag to be exactly true", () => {
    for (const value of [undefined, "", "TRUE", "1"]) {
      expect(envProblems({ ...complete, LOADOUT_TRUST_PROXY: value })).toEqual(['LOADOUT_TRUST_PROXY must be "true"']);
    }
  });

  test("needs a 32 character ban hash key only once erasure is on, and never prints it", () => {
    expect(envProblems({ ...complete, LOADOUT_ERASURE_JOB_ENABLED: "1", LOADOUT_BAN_HASH_KEY: "k".repeat(32) })).toEqual([]);
    expect(envProblems({ ...complete, LOADOUT_ERASURE_JOB_ENABLED: "0" })).toEqual([]);
    for (const key of ["", "s".repeat(31), `   ${"s".repeat(20)}            `]) {
      const problems = envProblems({ ...complete, LOADOUT_ERASURE_JOB_ENABLED: "1", LOADOUT_BAN_HASH_KEY: key });
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain("LOADOUT_BAN_HASH_KEY");
      expect(problems[0]).not.toContain("sssss");
    }
  });

  test("refuses run-time values that differ from the ones built into the image, without printing them", () => {
    const built = { NEXT_PUBLIC_LOADOUT_SITE_URL: "fixture", LOADOUT_REVIEW_HOST: "review.built.example" };
    const problems = envProblems(complete, built);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toStartWith("LOADOUT_REVIEW_HOST");
    expect(problems[0]).not.toContain("built.example");
  });

  test("warns when sign-in would stay off for want of scopes, or nobody is an owner", () => {
    expect(envWarnings({}).map((line) => line.split(" ")[0])).toEqual(["HCA_SCOPES", "LOADOUT_OWNER_EMAILS"]);
    expect(envWarnings({ HCA_SCOPES: "openid profile", LOADOUT_OWNER_EMAILS: "owner@example.test" })).toEqual([]);
  });

  test("warns about a review callback that is not https on the review host, without printing it", () => {
    const base = { HCA_SCOPES: "openid", LOADOUT_OWNER_EMAILS: "owner@example.test", LOADOUT_REVIEW_HOST: "review.example.test" };
    const good = "https://review.example.test/api/auth/hackclub/callback";
    expect(envWarnings({ ...base, HCA_REVIEW_REDIRECT_URI: good })).toEqual([]);
    for (const bad of [good.replace("https", "http"), good.replace("review.", "other."), good.replace("callback", "nope"), "not a url"]) {
      const warnings = envWarnings({ ...base, HCA_REVIEW_REDIRECT_URI: bad });
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toStartWith("HCA_REVIEW_REDIRECT_URI");
      expect(warnings[0]).not.toContain("example.test");
    }
  });
});

describe("container scheduled jobs", () => {
  test("lists the schedule the Nest deploy installs", () => {
    const nest = [...deployScript.matchAll(/^(\S+ \S+ \S+ \S+ \S+) root bash \S+\/run-cron-job\.sh (\S+) /gm)]
      .map(([, schedule, name]) => ({ name, schedule }));
    expect(nest.length).toBeGreaterThan(0);
    expect(cronJobs).toEqual(nest);
  });

  test("names only registered jobs and schedules every one", () => {
    for (const { name } of cronJobs) expect(JOB_NAMES as readonly string[]).toContain(name);
    expect(JOB_NAMES.filter((name) => !cronJobs.some((job) => job.name === name))).toEqual([]);
  });

  test("posts the bearer to the job's endpoint and fails on a refusal", async () => {
    const seen: string[] = [];
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        seen.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")}`);
        return new Response("{}", { status: request.headers.get("authorization") === "Bearer right" ? 200 : 403 });
      },
    });
    const run = async (secret: string, job: string) => {
      const child = Bun.spawn(["node", join(import.meta.dir, "container-cron.mjs"), job], {
        env: { ...process.env, CRON_SECRET: secret, LOADOUT_CRON_BASE_URL: server.url.origin },
        stdout: "pipe",
        stderr: "pipe",
      });
      return child.exited;
    };
    try {
      expect(await run("right", "queue-health")).toBe(0);
      expect(await run("wrong", "queue-health")).toBe(1);
      expect(await run("right", "no-such-job")).toBe(2);
      expect(await run("", "queue-health")).toBe(2);
      expect(seen).toEqual(["POST /api/cron/queue-health Bearer right", "POST /api/cron/queue-health Bearer wrong"]);
    } finally {
      await server.stop(true);
    }
  });
});
