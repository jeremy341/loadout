import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type NativePackages = { swc: string };
export type ArtifactInventory = { ok: boolean; missing: string[] };

function nativePackages(platform: string, arch: string): NativePackages | null {
  if (platform === "linux") {
    return { swc: `@next/swc-linux-${arch}-gnu` };
  }
  if (platform === "win32") {
    return { swc: `@next/swc-win32-${arch}-msvc` };
  }
  if (platform === "darwin") {
    return { swc: `@next/swc-darwin-${arch}` };
  }
  return null;
}

function hasFiles(directory: string): boolean {
  if (!existsSync(directory)) return false;
  return readdirSync(directory, { withFileTypes: true }).some((entry) => entry.isFile() || (entry.isDirectory() && hasFiles(join(directory, entry.name))));
}

function hasDocs(directory: string): boolean {
  if (!existsSync(directory)) return false;
  return readdirSync(directory, { withFileTypes: true }).some((entry) => entry.isFile() && entry.name.endsWith(".md") && statSync(join(directory, entry.name)).size > 0);
}

function hasMigration(directory: string): boolean {
  if (!existsSync(directory)) return false;
  return readdirSync(directory, { withFileTypes: true }).some((entry) => {
    if (!entry.isDirectory()) return false;
    const sql = join(directory, entry.name, "migration.sql");
    return existsSync(sql) && statSync(sql).size > 0;
  });
}

function resolveNativeModules(appDirectory: string, platform: string, arch: string, missing: string[]): void {
  const expected = nativePackages(platform, arch);
  if (!expected) {
    missing.push(`native modules for ${platform}-${arch}`);
    return;
  }

  let nextPackage: string;
  try {
    nextPackage = createRequire(join(appDirectory, "package.json")).resolve("next/package.json");
  } catch {
    missing.push("next");
    return;
  }

  const nextRequire = createRequire(nextPackage);
  try {
    const sharp = nextRequire("sharp");
    if (typeof sharp !== "function") missing.push("sharp native modules");
  } catch {
    missing.push("sharp native modules");
  }

  try {
    const swcEntry = nextRequire.resolve(expected.swc);
    if (extname(swcEntry) !== ".node") missing.push(expected.swc);
  } catch {
    missing.push(expected.swc);
  }
}

export function inspectNestArtifact(root: string, platform = process.platform, arch = process.arch): ArtifactInventory {
  const appDirectory = join(root, "apps", "landing");
  const missing: string[] = [];
  if (!hasDocs(join(root, "content", "docs"))) missing.push("content/docs/*.md");
  if (!hasMigration(join(appDirectory, "prisma", "migrations"))) missing.push("apps/landing/prisma/migrations/*/migration.sql");
  if (!hasFiles(join(appDirectory, "public"))) missing.push("apps/landing/public/*");
  if (!hasFiles(join(appDirectory, ".next", "static"))) missing.push("apps/landing/.next/static/*");
  if (!existsSync(join(appDirectory, ".next", "BUILD_ID"))) missing.push("apps/landing/.next/BUILD_ID");
  resolveNativeModules(appDirectory, platform, arch, missing);
  return { ok: missing.length === 0, missing };
}

const scriptPath = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === scriptPath) {
  const root = resolve(process.argv[2] ?? join(dirname(scriptPath), "../../.."));
  const result = inspectNestArtifact(root);
  if (result.ok) {
    console.log("Nest release artifact inventory: complete");
  } else {
    console.error(`Nest release artifact inventory failed: ${result.missing.join(", ")}`);
    process.exitCode = 1;
  }
}
