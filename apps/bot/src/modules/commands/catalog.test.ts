import { describe, expect, test } from "bun:test";
import { MAX_COMMANDS, createCatalog, type CommandInfo } from "./catalog";

const cmd = (name: string, over: Partial<CommandInfo> = {}): CommandInfo => ({ name, usage: name, summary: "Does a thing.", audience: "everyone", ...over });

describe("command catalog", () => {
  test("lists commands in the order they were added", () => {
    const catalog = createCatalog();
    catalog.add(cmd("/loadout-a"));
    catalog.add(cmd("/loadout-b"));
    expect(catalog.list().map((c) => c.name)).toEqual(["/loadout-a", "/loadout-b"]);
    expect(catalog.size()).toBe(2);
  });

  test("help text has one line per command and tags helper and admin commands", () => {
    const catalog = createCatalog();
    catalog.add(cmd("/loadout-first", { usage: "/loadout-first <a|b> ...", summary: "First example." }));
    catalog.add(cmd("/loadout-second", { audience: "helper", summary: "Second example." }));
    catalog.add(cmd("/loadout-addhelper", { audience: "admin", summary: "Add a helper." }));
    expect(catalog.helpText().split("\n")).toEqual([
      "/loadout-first <a|b> ...: First example.",
      "/loadout-second (helpers): Second example.",
      "/loadout-addhelper (admins): Add a helper.",
    ]);
  });

  test("help text read later sees commands added later", () => {
    const catalog = createCatalog();
    const read = () => catalog.helpText();
    expect(read()).toBe("");
    catalog.add(cmd("/loadout-late"));
    expect(read()).toContain("/loadout-late");
  });

  test("a duplicate name throws", () => {
    const catalog = createCatalog();
    catalog.add(cmd("/loadout-a"));
    expect(() => catalog.add(cmd("/loadout-a"))).toThrow("already in the catalog");
  });

  test("the catalog refuses more than Slack's import cap", () => {
    const catalog = createCatalog();
    for (let i = 0; i < MAX_COMMANDS; i++) catalog.add(cmd(`/loadout-${i}`));
    expect(() => catalog.add(cmd("/loadout-over"))).toThrow("full");
  });

  test("list returns a copy", () => {
    const catalog = createCatalog();
    catalog.add(cmd("/loadout-a"));
    (catalog.list() as CommandInfo[]).pop();
    expect(catalog.size()).toBe(1);
  });
});
