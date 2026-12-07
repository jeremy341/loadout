import { describe, expect, test } from "bun:test";
import { fakeApp, fakeCtx } from "./modules/_testkit";
import { moduleKey, registerDesk, registerOptional, warnMissingSafeguardWording, type StartupTarget } from "./startup";

function target(helpChannelId = ""): StartupTarget {
  const ctx = fakeCtx({ config: { helpChannelId } });
  return { app: fakeApp(), ctx, production: { modules: new Map() }, log: ctx.log };
}

describe("startup", () => {
  test("a module is keyed by its folder", () => {
    expect(moduleKey("./modules/tools/index.ts")).toBe("tools");
  });

  test("no help channel means no desk", async () => {
    expect(await registerDesk(target())).toEqual([]);
  });

  test("an optional module is registered under its own name or its key, and the production instance wins", async () => {
    const t = target();
    expect(await registerOptional(t, "./modules/tools/index.ts", async () => ({ register() {} }))).toEqual(["tools"]);
    t.production.modules.set("tools", { name: "from-production", register() {} });
    expect(await registerOptional(t, "./modules/tools/index.ts", async () => null)).toEqual(["from-production"]);
  });

  test("a missing, unusable or failing module registers nothing and does not throw", async () => {
    const t = target();
    const path = "./modules/orphan/index.ts";
    expect(await registerOptional(t, path, async () => null)).toEqual([]);
    expect(await registerOptional(t, path, async () => ({}) as never)).toEqual([]);
    expect(await registerOptional(t, path, async () => { throw new Error("broken import"); })).toEqual([]);
  });
});

describe("safeguarding wording warning", () => {
  function warnings(wording?: string): string[] {
    const seen: string[] = [];
    const log = { debug() {}, info() {}, warn: (event: string) => { seen.push(event); }, error() {} };
    warnMissingSafeguardWording(log, wording);
    return seen;
  }

  test("warns once when the wording is empty", () => {
    expect(warnings("")).toEqual(["safeguard_wording_missing"]);
    expect(warnings("")).toEqual(["safeguard_wording_missing"]);
    expect(warnings("  ")).toEqual(["safeguard_wording_missing"]);
  });

  test("the shipped wording is set, so a normal start says nothing", () => {
    expect(warnings()).toEqual([]);
  });

  test("says nothing when custom wording is set", () => {
    expect(warnings()).toEqual([]);
    expect(warnings("Other wording.")).toEqual([]);
  });
});
