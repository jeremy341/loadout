import { describe, expect, test } from "bun:test";
import { registerModulesSafely } from "./wiring";
import { fakeApp, fakeCtx } from "./modules/_testkit";

describe("optional startup registration", () => {
  test("logs a broken module and continues registering later modules", async () => {
    const app = fakeApp();
    const ctx = fakeCtx();
    const modules = [
      { name: "broken", register() { throw new Error("broken"); } },
      { name: "healthy", register() { app.events.set("healthy", async () => {}); } },
    ];
    const loaded = await registerModulesSafely(app, ctx, modules, ctx.log);
    expect(loaded).toEqual(["healthy"]);
    expect(app.events.has("healthy")).toBe(true);
    expect(ctx.log.events.some((event) => event.event === "module_load_failed")).toBe(true);
  });

});
