import { describe, expect, test } from "bun:test";
import { createBuffer, type Collected } from "./buffer";

const msg = (user: string, n: number, at = n): Collected => ({ user, ts: `1700.${String(n).padStart(6, "0")}`, text: `m${n}`, at });

describe("message buffer", () => {
  test("keeps the newest messages, dropping the oldest past the cap", () => {
    const buffer = createBuffer(3);
    for (let i = 1; i <= 5; i += 1) buffer.add(msg("U1", i));
    expect(buffer.take().map((m) => m.text)).toEqual(["m3", "m4", "m5"]);
  });

  test("take returns arrival order and empties the buffer, so later messages go to the next run", () => {
    const buffer = createBuffer();
    buffer.add(msg("U1", 1));
    buffer.add(msg("U2", 2));
    expect(buffer.take().map((m) => m.text)).toEqual(["m1", "m2"]);
    expect(buffer.size()).toBe(0);
    buffer.add(msg("U1", 3));
    expect(buffer.size()).toBe(1);
  });

  test("forget removes one person's messages and leaves the rest", () => {
    const buffer = createBuffer();
    buffer.add(msg("U1", 1));
    buffer.add(msg("U2", 2));
    buffer.add(msg("U1", 3));
    buffer.forget(new Set(["U1"]));
    expect(buffer.take().map((m) => m.user)).toEqual(["U2"]);
  });

  test("pruneBefore drops messages that arrived earlier than the cut-off", () => {
    const buffer = createBuffer();
    buffer.add(msg("U1", 1, 100));
    buffer.add(msg("U1", 2, 300));
    buffer.pruneBefore(200);
    expect(buffer.take().map((m) => m.text)).toEqual(["m2"]);
  });

  test("clear empties it", () => {
    const buffer = createBuffer();
    buffer.add(msg("U1", 1));
    buffer.clear();
    expect(buffer.size()).toBe(0);
  });
});
