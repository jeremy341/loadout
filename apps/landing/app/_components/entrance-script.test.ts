import { describe, expect, test } from "bun:test";
import { ENTRANCE_FAILSAFE_MS, ENTRANCE_KEY, PRE_PAINT_SCRIPT, shouldEnter, type EntranceEnv } from "./entrance-script";

const play: EntranceEnv = { paused: false, contrast: false, markingsHidden: false, path: "/", hash: "", navigation: "navigate", seen: false };

describe("shouldEnter", () => {
  test("plays on a first, normal homepage load", () => {
    expect(shouldEnter(play)).toBe(true);
  });

  const blocked: [string, Partial<EntranceEnv>][] = [
    ["reduced or paused motion", { paused: true }],
    ["a contrast mode", { contrast: true }],
    ["hidden markings", { markingsHidden: true }],
    ["another path", { path: "/docs" }],
    ["a platform path", { path: "/dashboard" }],
    ["a hash", { hash: "#faq" }],
    ["a reload", { navigation: "reload" }],
    ["back or forward", { navigation: "back_forward" }],
    ["an unknown navigation type", { navigation: undefined }],
    ["an earlier play in the tab", { seen: true }],
  ];
  for (const [name, change] of blocked) {
    test(`does not play with ${name}`, () => {
      expect(shouldEnter({ ...play, ...change })).toBe(false);
    });
  }
});

type FakeOptions = {
  media?: string[];
  local?: Record<string, string>;
  session?: Record<string, string> | "throws";
  path?: string;
  hash?: string;
  navigation?: string;
};

// Runs the real script string against stand-ins for the browser globals it reads.
function run(options: FakeOptions = {}) {
  const dataset: Record<string, string> = {};
  const document = { documentElement: { dataset } };
  const matchMedia = (query: string) => ({ matches: (options.media ?? []).includes(query) });
  const local = options.local ?? {};
  const localStorage = { getItem: (key: string) => local[key] ?? null };
  const store = options.session === "throws" ? null : { ...(options.session ?? {}) };
  const sessionStorage = {
    getItem: (key: string) => { if (!store) throw new Error("blocked"); return store[key] ?? null; },
    setItem: (key: string, value: string) => { if (!store) throw new Error("blocked"); store[key] = value; },
  };
  const performance = { getEntriesByType: () => [{ type: options.navigation ?? "navigate" }] };
  const location = { pathname: options.path ?? "/", hash: options.hash ?? "" };
  const timers: { run: () => void; ms: number }[] = [];
  const setTimeout = (run: () => void, ms: number) => { timers.push({ run, ms }); };
  new Function("document", "matchMedia", "localStorage", "sessionStorage", "performance", "location", "setTimeout", PRE_PAINT_SCRIPT)(
    document, matchMedia, localStorage, sessionStorage, performance, location, setTimeout,
  );
  return { dataset, store, timers };
}

describe("the pre-paint script", () => {
  test("sets the motion flag and starts the entrance on a first homepage load, writing the session key", () => {
    const { dataset, store } = run();
    expect(dataset.motionPaused).toBe("false");
    expect(dataset.entering).toBe("1");
    expect(store?.[ENTRANCE_KEY]).toBe("1");
  });

  test("ends the entrance on its own after the failsafe, without waiting for hydration", () => {
    const { dataset, timers } = run();
    expect(timers.map((timer) => timer.ms)).toEqual([ENTRANCE_FAILSAFE_MS]);
    timers[0].run();
    expect(dataset.entering).toBeUndefined();
  });

  test("starts no timer when it does not play", () => {
    expect(run({ path: "/docs" }).timers).toEqual([]);
  });

  test("does not replay once the session key is set", () => {
    expect(run({ session: { [ENTRANCE_KEY]: "1" } }).dataset.entering).toBeUndefined();
  });

  test("reduced motion pauses motion and never starts the entrance", () => {
    const { dataset } = run({ media: ["(prefers-reduced-motion: reduce)"] });
    expect(dataset.motionPaused).toBe("true");
    expect(dataset.entering).toBeUndefined();
  });

  test("the stored Reduce motion choice does the same", () => {
    const { dataset } = run({ local: { "loadout-reduce-motion": "true" } });
    expect(dataset.motionPaused).toBe("true");
    expect(dataset.entering).toBeUndefined();
  });

  test("contrast modes and hidden markings never start it", () => {
    expect(run({ media: ["(prefers-contrast: more)"] }).dataset.entering).toBeUndefined();
    expect(run({ media: ["(forced-colors: active)"] }).dataset.entering).toBeUndefined();
    expect(run({ local: { "loadout-strong-contrast": "true" } }).dataset.entering).toBeUndefined();
    expect(run({ local: { "loadout-hide-markings": "true" } }).dataset.entering).toBeUndefined();
  });

  test("other paths, hashes and reloads never start it", () => {
    expect(run({ path: "/dashboard" }).dataset.entering).toBeUndefined();
    expect(run({ path: "/docs" }).dataset.entering).toBeUndefined();
    expect(run({ hash: "#faq" }).dataset.entering).toBeUndefined();
    expect(run({ navigation: "reload" }).dataset.entering).toBeUndefined();
  });

  test("blocked session storage counts as seen, and the motion flag is still set", () => {
    const { dataset } = run({ session: "throws" });
    expect(dataset.motionPaused).toBe("false");
    expect(dataset.entering).toBeUndefined();
  });
});
