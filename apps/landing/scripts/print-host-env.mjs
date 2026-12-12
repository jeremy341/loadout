// Prints the values a host environment file gives the app, as NUL-separated name and value pairs for host-env.sh to export.
// The file is read by @next/env, the loader Next runs for .env.local, so the deploy and the cron runner see the same values as
// the running app, and the file is never run as shell. As when the file was sourced, it wins over a value already set here.
// Usage: node print-host-env.mjs <app-dir> <env-file>
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const [appDir, envFile] = process.argv.slice(2);
if (!appDir || !envFile) {
  process.stderr.write("usage: print-host-env.mjs <app-dir> <env-file>\n");
  process.exit(2);
}

// next is resolved from the release being deployed, and @next/env from beside that copy of next.
const fromApp = createRequire(path.resolve(appDir, "package.json"));
const requireFromApp = createRequire(fromApp.resolve("next/package.json"));
const { processEnv } = requireFromApp("@next/env");

const contents = fs.readFileSync(envFile, "utf8");
// The loader keeps a value that is already set, so the names the file assigns are cleared first.
for (const [, name] of contents.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=/gm)) delete process.env[name];
// The fourth argument forces the read: without it, a process that already marked its environment as processed returns nothing.
const [, fromFile] = processEnv([{ path: path.basename(envFile), contents, env: {} }], path.dirname(envFile), console, true);

// A name the shell cannot export is left out here. The app still reads it from the same file through .env.local.
const SHELL_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
let out = "";
for (const [name, value] of Object.entries(fromFile)) {
  if (SHELL_NAME.test(name)) out += `${name}\0${value}\0`;
}
process.stdout.write(out);
