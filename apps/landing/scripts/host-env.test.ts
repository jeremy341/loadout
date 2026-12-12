import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// The host file is dotenv-format text. The app reads it through @next/env (on the release's own node_modules), and the deploy
// and the cron runner must see the same values. A shell `source` of the file gets them wrong: "&" ends the statement, a space
// starts a command, backticks run, and single quotes are not expanded the way the app expands them.

const appDir = resolve(import.meta.dir, "..");
const runCron = join(import.meta.dir, "run-cron-job.sh");
const hostEnvScript = join(import.meta.dir, "host-env.sh");

// One line per case. Each name is read by the app as it is written here.
const FIXTURE_LINES = [
  "# host environment fixture",
  "DATABASE_URL=postgres://u:p@db.example:5432/loadout?sslmode=require&connection_limit=5",
  "CRON_SECRET=s3cret&part two",
  "PLAIN=abc",
  "export EXPORTED=exp value",
  "SPACED=abc def",
  'DOUBLE="hello world # kept"',
  "SINGLE='single $HOME and ${HOME}'",
  "DOLLAR=ab$HOME-c",
  'ESCAPED="line1\\nline2"',
  "TICKS=tok`echo ran`en",
  "SPECIAL=a;b|c<d>e(f)*g",
  "EQUALS=a=b=c",
  "TRAIL=value # trailing comment",
  "EMPTY=",
  "CRLF=crlf-value\r",
  "not a valid line",
  "LAST=no-newline-at-end",
];
const FIXTURE = FIXTURE_LINES.join("\n");
const NAMES = ["DATABASE_URL", "CRON_SECRET", "PLAIN", "EXPORTED", "SPACED", "DOUBLE", "SINGLE", "DOLLAR", "ESCAPED", "TICKS", "SPECIAL", "EQUALS", "TRAIL", "EMPTY", "CRLF", "LAST"];

// Only these reach the children, so HOME and PATH are the same on both sides of every comparison. HOME has no leading slash:
// Git Bash rewrites a POSIX-looking variable on its way to a Windows node, which would make the two sides differ on Windows only.
const BASE_ENV = { PATH: process.env.PATH ?? "", HOME: "loadout-home" };

function scratch(): string {
  return mkdtempSync(join(tmpdir(), "host-env-"));
}

// What the app itself sees: a child process that runs the same loader Next runs at startup, with nothing else in its environment.
function appValues(contents: string): Record<string, string | undefined> {
  const dir = scratch();
  try {
    writeFileSync(join(dir, ".env.local"), contents);
    const probe = `
      const { createRequire } = require("node:module");
      const path = require("node:path");
      const requireFromApp = createRequire(require.resolve("next/package.json", { paths: [${JSON.stringify(appDir)}] }));
      const { loadEnvConfig } = requireFromApp("@next/env");
      loadEnvConfig(${JSON.stringify(dir)}, false, { error: () => {} }, true);
      const names = ${JSON.stringify(NAMES)};
      process.stdout.write(JSON.stringify(Object.fromEntries(names.map((name) => [name, process.env[name]]))));
    `;
    const result = Bun.spawnSync([process.execPath, "--no-env-file", "-e", probe], { cwd: dir, env: BASE_ENV });
    expect(result.exitCode).toBe(0);
    return JSON.parse(new TextDecoder().decode(result.stdout));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The same values as the deploy shell and the cron runner get them from host-env.sh.
function shellValues(contents: string): Record<string, string | undefined> {
  const dir = scratch();
  try {
    const envFile = join(dir, "loadout.env");
    writeFileSync(envFile, contents);
    const script = `. "$1"; load_host_env "$2" "$3" || exit 1; for n in ${NAMES.join(" ")}; do printf '%s\\0%s\\0' "$n" "\${!n-__unset__}"; done`;
    const result = Bun.spawnSync(["bash", "-c", script, "bash", hostEnvScript, appDir, envFile], { env: BASE_ENV });
    expect(new TextDecoder().decode(result.stderr)).toBe("");
    expect(result.exitCode).toBe(0);
    const parts = new TextDecoder().decode(result.stdout).split("\0");
    const out: Record<string, string | undefined> = {};
    for (let i = 0; i + 1 < parts.length; i += 2) out[parts[i]] = parts[i + 1] === "__unset__" ? undefined : parts[i + 1];
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("host environment file is read the way the app reads it", () => {
  test("every fixture name has the value the app loads", () => {
    const app = appValues(FIXTURE);
    const shell = shellValues(FIXTURE);
    for (const name of NAMES) expect({ name, value: shell[name] }).toEqual({ name, value: app[name] });
  });

  test("the file wins over a value already in the environment", () => {
    const dir = scratch();
    try {
      const envFile = join(dir, "loadout.env");
      writeFileSync(envFile, "PLAIN=from-file");
      const script = `. "$1"; load_host_env "$2" "$3" || exit 1; printf '%s' "$PLAIN"`;
      const result = Bun.spawnSync(["bash", "-c", script, "bash", hostEnvScript, appDir, envFile], { env: { ...BASE_ENV, PLAIN: "inherited" } });
      expect(new TextDecoder().decode(result.stdout)).toBe("from-file");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a value with & or a space keeps all of it", () => {
    const shell = shellValues(FIXTURE);
    expect(shell.DATABASE_URL).toBe("postgres://u:p@db.example:5432/loadout?sslmode=require&connection_limit=5");
    expect(shell.CRON_SECRET).toBe("s3cret&part two");
    expect(shell.SPACED).toBe("abc def");
  });

  test("nothing in a value is run as a command", () => {
    const shell = shellValues(FIXTURE);
    expect(shell.TICKS).toBe("tok`echo ran`en");
    expect(shell.SPECIAL).toBe("a;b|c<d>e(f)*g");
  });

  test("the run-cron-job bearer is the app's CRON_SECRET", () => {
    const dir = scratch();
    try {
      const envFile = join(dir, "loadout.env");
      writeFileSync(envFile, FIXTURE);
      // A stub curl records the Authorization header instead of calling the app.
      const bin = join(dir, "bin");
      mkdirSync(bin);
      const headerLog = join(dir, "header.txt");
      writeFileSync(join(bin, "curl"), `#!/usr/bin/env bash\nfor a in "$@"; do case "$a" in Authorization:*) printf '%s' "$a" > "${headerLog}";; esac; done\n`, { mode: 0o755 });
      const cron = Bun.spawnSync(["bash", runCron, "queue-health", envFile], { env: { ...BASE_ENV, PATH: `${bin}:${BASE_ENV.PATH}` } });
      expect(new TextDecoder().decode(cron.stderr)).toBe("");
      expect(cron.exitCode).toBe(0);
      const sent = readFileSync(headerLog, "utf8");
      expect(sent).toBe(`Authorization: Bearer ${appValues(FIXTURE).CRON_SECRET}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
