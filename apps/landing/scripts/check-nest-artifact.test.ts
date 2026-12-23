import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { inspectNestArtifact } from "./check-nest-artifact";

const roots: string[] = [];
// The first native-module resolution touches a cold Windows temp tree and can exceed Bun's default five seconds.
const testTimeout = process.platform === "win32" ? 30_000 : 5_000;

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "loadout-nest-artifact-"));
  roots.push(root);
  return root;
}

function write(root: string, path: string, value = "present"): void {
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, value);
}

function writePackage(root: string, name: string, main = "index.js", source = "module.exports = {};"): void {
  const directory = join(root, "apps/landing/node_modules", ...name.split("/"));
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, "package.json"), JSON.stringify({ name, version: "1.0.0", main }));
  writeFileSync(join(directory, main), source);
}

function completeArtifact(): string {
  const root = makeRoot();
  write(root, "content/docs/faq.md");
  write(root, "apps/landing/prisma/migrations/0001_init/migration.sql");
  write(root, "apps/landing/public/icon.svg");
  write(root, "apps/landing/.next/BUILD_ID");
  write(root, "apps/landing/.next/static/chunks/app.js");
  writePackage(root, "next");
  writePackage(
    root,
    "sharp",
    "index.js",
    'require("@img/sharp-linux-x64"); require("@img/sharp-libvips-linux-x64"); module.exports = () => {};',
  );
  writePackage(root, "@next/swc-linux-x64-gnu", "next-swc.node");
  writePackage(root, "@img/sharp-linux-x64");
  writePackage(root, "@img/sharp-libvips-linux-x64");
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("Nest artifact inventory", () => {
  test("accepts a complete Linux release artifact", () => {
    expect(inspectNestArtifact(completeArtifact(), "linux", "x64")).toEqual({ ok: true, missing: [] });
  }, testTimeout);

  test("rejects missing Docs, migrations, static assets, and native modules", () => {
    const root = completeArtifact();
    rmSync(join(root, "content/docs/faq.md"));
    rmSync(join(root, "apps/landing/prisma/migrations/0001_init/migration.sql"));
    rmSync(join(root, "apps/landing/public/icon.svg"));
    rmSync(join(root, "apps/landing/.next/static"), { recursive: true, force: true });
    rmSync(join(root, "apps/landing/node_modules/@next/swc-linux-x64-gnu"), { recursive: true, force: true });
    rmSync(join(root, "apps/landing/node_modules/@img/sharp-linux-x64"), { recursive: true, force: true });
    const result = inspectNestArtifact(root, "linux", "x64");
    expect(result.ok).toBe(false);
    expect(result.missing).toContain("content/docs/*.md");
    expect(result.missing).toContain("apps/landing/prisma/migrations/*/migration.sql");
    expect(result.missing).toContain("apps/landing/public/*");
    expect(result.missing).toContain("apps/landing/.next/static/*");
    expect(result.missing).toContain("@next/swc-linux-x64-gnu");
    expect(result.missing).toContain("sharp native modules");
  }, testTimeout);
});
