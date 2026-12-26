import { describe, expect, test } from "bun:test";
import { fakeApp, fakeCtx } from "./modules/_testkit";
import { errorName, moduleKey, registerDesk, registerOptional, shutdownSteps, type StartupTarget } from "./startup";

function target(helpChannelId = ""): StartupTarget {
  const ctx = fakeCtx({ config: { helpChannelId } });
  return { app: fakeApp(), ctx, production: { modules: new Map() }, log: ctx.log };
}

describe("startup", () => {
  // Bun's failed dynamic import is a ResolveMessage, not an Error: the log should still say which failure it was.
  test("a startup error is named by its name, or by the code or name of a value that is not an Error", () => {
    expect(errorName(new TypeError("boom"))).toBe("TypeError");
    expect(errorName({ code: "ERR_MODULE_NOT_FOUND", message: "Cannot find module './x' from 'index.ts'" })).toBe("ERR_MODULE_NOT_FOUND");
    expect(errorName({ name: "ResolveMessage" })).toBe("ResolveMessage");
    expect(errorName({ code: "contains spaces and a path /home/me" })).toBe("unknown");
    expect(errorName("a plain string")).toBe("unknown");
    expect(errorName(null)).toBe("unknown");
  });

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

describe("shutdown", () => {
  test("the drain hooks run before the app stops, and a failing hook does not stop the shutdown", async () => {
    const order: string[] = [];
    const ctx = fakeCtx();
    await shutdownSteps({ stop: async () => { order.push("stop"); } }, ctx.log, [
      async () => { order.push("drain-outbox"); },
      async () => { throw new Error("boom"); },
    ]);
    expect(order).toEqual(["drain-outbox", "stop"]);
    expect(ctx.log.events.some((e) => e.event === "shutdown_hook_failed")).toBe(true);
  });

  // Events keep arriving, and are acked, until the app has stopped: a database closed before that loses them.
  test("what the event handlers need, such as the database, is closed after the app stops", async () => {
    const order: string[] = [];
    const ctx = fakeCtx();
    const stop = async () => {
      order.push("stop");
      throw new Error("socket already gone");
    };
    await shutdownSteps({ stop }, ctx.log, [async () => { order.push("drain-outbox"); }], [async () => { order.push("close-db"); }]);
    expect(order).toEqual(["drain-outbox", "stop", "close-db"]);
  });
});
