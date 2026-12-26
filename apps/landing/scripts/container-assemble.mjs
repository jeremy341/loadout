// Run once inside the image build (apps/landing/Dockerfile), after `next build`. It writes two things the runtime stage copies:
//
//   <out>/build-info.json   the values `next build` baked in, so the start command can refuse different ones
//   <out>/migrate/          the Prisma CLI with its whole dependency closure, at the versions bun.lock pinned, plus the
//                           schema and migrations. The app's own traced node_modules has no CLI.
//
// Bun's isolated layout keeps each package in node_modules/.bun/<name@version>/node_modules, with a link there for every
// dependency, so following those links gives the closure.
import { cpSync, lstatSync, mkdirSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUILT_NAMES } from "./container-env.mjs";

const appDirectory = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const root = path.resolve(appDirectory, "../..");
const store = path.join(root, "node_modules/.bun");
const out = path.resolve(process.argv[2] ?? "/out");
const migrate = path.join(out, "migrate");

// Optional peers the CLI does not load to run `migrate deploy`. The Studio and dev-server packages look unused too, but the CLI
// requires them as soon as it starts, so they stay.
const LEFT_OUT = new Set(["typescript", "react", "react-dom"]);

const entryOf = (directory) => path.relative(store, directory).split(path.sep)[0];

function linksIn(modules) {
  return readdirSync(modules).flatMap((name) => {
    const full = path.join(modules, name);
    if (lstatSync(full).isSymbolicLink()) return [{ name, full }];
    if (!name.startsWith("@")) return [];
    return readdirSync(full)
      .map((child) => ({ name: `${name}/${child}`, full: path.join(full, child) }))
      .filter((link) => lstatSync(link.full).isSymbolicLink());
  });
}

const prismaHome = realpathSync(path.join(appDirectory, "node_modules/prisma"));
const queue = [entryOf(prismaHome)];
const entries = new Set(queue);
while (queue.length > 0) {
  for (const link of linksIn(path.join(store, queue.pop(), "node_modules"))) {
    if (LEFT_OUT.has(link.name)) continue;
    const entry = entryOf(realpathSync(link.full));
    if (!entries.has(entry)) {
      entries.add(entry);
      queue.push(entry);
    }
  }
}

mkdirSync(path.join(migrate, "node_modules/.bun"), { recursive: true });
for (const entry of entries) {
  cpSync(path.join(store, entry), path.join(migrate, "node_modules/.bun", entry), { recursive: true, verbatimSymlinks: true });
}
symlinkSync(path.join(".bun", path.relative(store, prismaHome)), path.join(migrate, "node_modules/prisma"), "dir");
cpSync(path.join(appDirectory, "prisma.config.ts"), path.join(migrate, "prisma.config.ts"));
cpSync(path.join(appDirectory, "prisma"), path.join(migrate, "prisma"), { recursive: true });

const built = Object.fromEntries(BUILT_NAMES.map((name) => [name, process.env[name] ?? ""]));
writeFileSync(path.join(out, "build-info.json"), `${JSON.stringify(built, null, 2)}\n`);
console.log(`Migration tools: ${entries.size} packages`);
