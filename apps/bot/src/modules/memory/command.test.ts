import { describe, expect, test } from "bun:test";
import { parseMemoryCommand } from "./command";

const TARGET = "U0000000ADA1";

describe("memory command words", () => {
  test("the self words, in any case, with spaces at the ends and between words trimmed", () => {
    expect(parseMemoryCommand("memory")).toEqual({ kind: "show" });
    expect(parseMemoryCommand("  Memory Show  ")).toEqual({ kind: "show" });
    expect(parseMemoryCommand("memory off")).toEqual({ kind: "off" });
    expect(parseMemoryCommand("memory   delete    ALL")).toEqual({ kind: "delete_all" });
  });

  test("delete takes exactly one id, and is a usage line without one", () => {
    expect(parseMemoryCommand("memory delete abc123")).toEqual({ kind: "delete", id: "abc123" });
    expect(parseMemoryCommand("memory delete")).toEqual({ kind: "delete", id: null });
    expect(parseMemoryCommand("memory delete two ids")).toEqual({ kind: "delete", id: null });
    expect(parseMemoryCommand(`memory delete ${"x".repeat(65)}`)).toEqual({ kind: "delete", id: null });
  });

  test("lookup and purge need a mention, and keep the reason in the person's own case", () => {
    expect(parseMemoryCommand(`memory lookup <@${TARGET}> Checking a report`)).toEqual({ kind: "lookup", target: TARGET, reason: "Checking a report" });
    expect(parseMemoryCommand(`memory purge <@${TARGET}|ada> asked by the owner`)).toEqual({ kind: "purge", target: TARGET, reason: "asked by the owner" });
    expect(parseMemoryCommand("memory lookup Ada some reason")).toEqual({ kind: "lookup", target: null, reason: "Ada some reason" });
    expect(parseMemoryCommand(`memory purge <@${TARGET}>`)).toEqual({ kind: "purge", target: TARGET, reason: "" });
  });

  test("anything else that starts with memory is not a memory command", () => {
    expect(parseMemoryCommand("memory leak in my code?")).toBeNull();
    expect(parseMemoryCommand("remember the memory")).toBeNull();
  });

});
