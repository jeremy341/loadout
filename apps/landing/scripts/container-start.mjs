// Start command of the site image (apps/landing/Dockerfile). In the order scripts/deploy-nest.sh uses: check the environment,
// apply the database migrations, then serve. A failure exits before anything listens, so the new container never becomes ready.
//
//   node scripts/container-start.mjs            check, migrate, serve
//   node scripts/container-start.mjs migrate    check, migrate, exit (a release step run on its own)
//   node scripts/container-start.mjs check      check, exit
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { envProblems, envWarnings } from "./container-env.mjs";

const appDirectory = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const migrateDirectory = path.resolve(appDirectory, "../../migrate");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function builtValues() {
  const file = path.join(appDirectory, "build-info.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// True when the directory sits on its own mount. On anything else a redeploy throws the files away.
function onVolume(directory) {
  if (!existsSync("/proc/self/mountinfo")) return true;
  const mounts = readFileSync("/proc/self/mountinfo", "utf8").split("\n").map((line) => line.split(" ")[4]);
  const real = realpathSync(directory);
  return mounts.some((mount) => mount && mount !== "/" && (real === mount || real.startsWith(`${mount}/`)));
}

function prepareUploads() {
  const directory = process.env.LOADOUT_UPLOAD_DIR;
  const uploadsOn = process.env.LOADOUT_UPLOADS === "true";
  try {
    mkdirSync(directory, { recursive: true });
    accessSync(directory, constants.W_OK);
  } catch {
    const message = `LOADOUT_UPLOAD_DIR (${directory}) cannot be written by user ${process.getuid?.() ?? "?"}`;
    if (uploadsOn) fail(message);
    console.warn(`Warning: ${message}; reviewer note pictures and uploads will fail`);
    return;
  }
  if (uploadsOn && !onVolume(directory)) {
    console.warn(`Warning: ${directory} is not a mounted volume; uploaded files are lost when this container is replaced`);
  }
}

function migrate() {
  const prisma = path.join(migrateDirectory, "node_modules/prisma/build/index.js");
  console.log("Applying database migrations");
  const result = spawnSync(process.execPath, [prisma, "migrate", "deploy"], { cwd: migrateDirectory, stdio: "inherit" });
  if (result.status !== 0) {
    console.error("Database migration failed; the server was not started");
    process.exit(result.status ?? 1);
  }
}

const mode = process.argv[2] ?? "serve";
if (!["serve", "migrate", "check"].includes(mode)) fail("usage: container-start.mjs [serve|migrate|check]");

const problems = envProblems(process.env, builtValues());
if (problems.length > 0) fail(`The site cannot start:\n${problems.map((line) => `  - ${line}`).join("\n")}`);
for (const line of envWarnings(process.env)) console.warn(`Warning: ${line}`);
if (mode === "check") {
  console.log("Environment is complete");
  process.exit(0);
}

// The same default the Nest deploy sets: the pre-check stays off until its service is configured.
process.env.LOADOUT_PRECHECK ||= "off";
process.env.LOADOUT_UPLOAD_DIR ||= "/data/uploads";

if (mode === "migrate") {
  migrate();
  process.exit(0);
}

prepareUploads();
if (process.env.LOADOUT_MIGRATE_ON_START === "false") {
  console.log("Skipping migrations: LOADOUT_MIGRATE_ON_START is false");
} else {
  migrate();
}

// Kubernetes sets HOSTNAME to the pod name, which would bind the server to one interface only.
process.env.HOSTNAME = "0.0.0.0";
process.env.PORT ||= "3000";
await import(pathToFileURL(path.join(appDirectory, "server.js")).href);
