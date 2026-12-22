import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";

test("the client-safe Lapse module has no server-only runtime imports", () => {
  const source = readFileSync(new URL("./lapse.ts", import.meta.url), "utf8");
  const runtimeDependencies = [...source.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^\r\n]*\bfrom\s+["']([^"']+)["']/gm)]
    .map((match) => match[1]);

  expect(runtimeDependencies).not.toContain("./db");
  expect(runtimeDependencies).not.toContain("./hackatime/oauth");
  expect(runtimeDependencies).not.toContain("./hackatime/lapses");
  expect(runtimeDependencies).not.toContain("./lapse-server");
});
