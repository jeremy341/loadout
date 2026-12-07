import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// index.ts starts the bot when it is imported, so this reads its OPTIONAL_MODULES list as text. A misspelt path would otherwise
// skip a module without any error, so each listed folder must hold a real module.
const SRC = import.meta.dir;
const source = readFileSync(join(SRC, "index.ts"), "utf8");
const list = source.slice(source.indexOf("const OPTIONAL_MODULES"), source.indexOf("] as const;"));
const folders = [...list.matchAll(/"\.\/modules\/([a-z]+)\/index\.ts"/g)].map((m) => m[1] ?? "");

describe("the optional module list in index.ts", () => {
  test("lists the modules by their folder and each folder has an index.ts", () => {
    expect(folders.length).toBeGreaterThan(0);
    for (const folder of folders) expect(existsSync(join(SRC, "modules", folder, "index.ts"))).toBe(true);
  });

  test("includes the delete-by-reaction and welcome modules", () => {
    expect(folders).toContain("reactdelete");
    expect(folders).toContain("welcome");
  });

  test("each listed module exports something with a register function", async () => {
    for (const folder of folders) {
      const loaded = (await import(`./modules/${folder}/index.ts`)) as { default?: { register?: unknown }; register?: unknown };
      const register = loaded.default?.register ?? loaded.register;
      expect(typeof register).toBe("function");
    }
  });
});
