import { describe, expect, test } from "bun:test";
import { createRequesterMemory } from "./requesters";

describe("createRequesterMemory", () => {
  test("remembers who made a picture until it is forgotten", () => {
    const memory = createRequesterMemory(10);
    memory.remember("F0000000AAA1", "U0000000ADA1");
    expect(memory.requesterOf("F0000000AAA1")).toBe("U0000000ADA1");
    memory.forget("F0000000AAA1");
    expect(memory.requesterOf("F0000000AAA1")).toBeUndefined();
  });

  test("is capped: the oldest picture is dropped first", () => {
    const memory = createRequesterMemory(2);
    memory.remember("F0000000AAA1", "U0000000ADA1");
    memory.remember("F0000000BBB2", "U0000000BEA1");
    memory.remember("F0000000CCC3", "U0000000CAA1");
    expect(memory.requesterOf("F0000000AAA1")).toBeUndefined();
    expect(memory.requesterOf("F0000000BBB2")).toBe("U0000000BEA1");
    expect(memory.requesterOf("F0000000CCC3")).toBe("U0000000CAA1");
  });
});
