import { expect, test } from "bun:test";
import { MoleEngine } from "./engine";

test("completed one-shot timers leave the mascot's live registry", () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const callbacks = new Map<number, () => void>();
  let nextId = 0;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setTimeout(callback: () => void) {
        const id = ++nextId;
        callbacks.set(id, callback);
        return id;
      },
    },
  });

  const engineLike = { timers: [] as number[] };
  const later = (MoleEngine.prototype as unknown as {
    later: (this: MoleEngine, task: () => void, ms: number) => void;
  }).later;
  let calls = 0;

  try {
    later.call(engineLike as unknown as MoleEngine, () => { calls += 1; }, 25);
    expect(engineLike.timers).toEqual([1]);

    const callback = callbacks.get(1);
    expect(callback).toBeDefined();
    callbacks.delete(1);
    callback?.();

    expect(calls).toBe(1);
    expect(engineLike.timers).toEqual([]);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
