import { describe, expect, test } from "bun:test";
import { createDisplayPreferencesStore, DEFAULT_PREFERENCES } from "./display-preferences";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    values,
  };
}

describe("display preferences store", () => {
  test("migrates the old color-safe choice and persists the selected profile", () => {
    const storage = memoryStorage({ "loadout-theme": "light", "loadout-color-safe": "true" });
    const store = createDisplayPreferencesStore(() => storage);
    expect(store.getSnapshot()).toEqual(DEFAULT_PREFERENCES);

    const unsubscribe = store.subscribe(() => {});
    expect(store.getSnapshot()).toEqual({ ...DEFAULT_PREFERENCES, theme: "light", colorVision: "deuteranopia" });
    store.setColorVision("tritanopia");
    store.setReduceMotion(true);
    expect(storage.values.get("loadout-theme")).toBe("light");
    expect(storage.values.get("loadout-color-safe")).toBe("true");
    expect(storage.values.get("loadout-color-vision")).toBe("tritanopia");
    expect(storage.values.get("loadout-reduce-motion")).toBe("true");
    unsubscribe();
  });

  test("migrates a saved hide-grain choice and allows it to be changed back", () => {
    const storage = memoryStorage({ "loadout-hide-grain": "true" });
    const store = createDisplayPreferencesStore(() => storage);
    const unsubscribe = store.subscribe(() => {});
    expect(store.getSnapshot().grain).toBe("off");
    store.setPreference("grain", "animated");
    expect(store.getSnapshot().grain).toBe("animated");
    expect(storage.values.get("loadout-grain")).toBe("animated");
    unsubscribe();
  });

  test("migrates legacy simplify decoration into independent quiet choices", () => {
    const storage = memoryStorage({ "loadout-simplify-decoration": "true" });
    const store = createDisplayPreferencesStore(() => storage);
    const unsubscribe = store.subscribe(() => {});

    expect(store.getSnapshot()).toEqual({
      ...DEFAULT_PREFERENCES, grain: "off", hideGrid: true, hideAscii: true,
      hideMascot: true, hideMarkings: true,
    });
    expect(storage.values.get("loadout-grain")).toBe("off");
    expect(storage.values.get("loadout-hide-grid")).toBe("true");
    expect(storage.values.get("loadout-hide-ascii")).toBe("true");
    expect(storage.values.get("loadout-hide-mascot")).toBe("true");
    expect(storage.values.get("loadout-hide-markings")).toBe("true");

    store.setPreference("hideAscii", false);
    store.setPreference("grain", "still");
    expect(store.getSnapshot().hideAscii).toBe(false);
    expect(store.getSnapshot().grain).toBe("still");
    expect(storage.values.get("loadout-hide-ascii")).toBe("false");
    expect(storage.values.get("loadout-grain")).toBe("still");
    unsubscribe();
  });

  test("migrates legacy simplify over old grain but preserves a later grain choice", () => {
    const storage = memoryStorage({
      "loadout-simplify-decoration": "true",
      "loadout-grain": "animated",
    });
    const migrated = createDisplayPreferencesStore(() => storage);
    const unsubscribe = migrated.subscribe(() => {});

    expect(migrated.getSnapshot().grain).toBe("off");
    expect(storage.values.get("loadout-grain")).toBe("off");
    migrated.setPreference("grain", "animated");
    unsubscribe();

    const restored = createDisplayPreferencesStore(() => storage);
    const unsubscribeRestored = restored.subscribe(() => {});
    expect(restored.getSnapshot().grain).toBe("animated");
    unsubscribeRestored();
  });

  test("existing independent choices take priority over the legacy setting", () => {
    const storage = memoryStorage({
      "loadout-simplify-decoration": "true",
      "loadout-hide-grid": "false",
      "loadout-hide-ascii": "true",
      "loadout-grain": "animated",
    });
    const store = createDisplayPreferencesStore(() => storage);
    const unsubscribe = store.subscribe(() => {});

    expect(store.getSnapshot()).toEqual({
      ...DEFAULT_PREFERENCES, grain: "animated", hideGrid: false, hideAscii: true,
      hideMascot: true, hideMarkings: true,
    });
    unsubscribe();
  });

  test("reset persists explicit defaults that supersede the legacy setting", () => {
    const storage = memoryStorage({ "loadout-simplify-decoration": "true" });
    const store = createDisplayPreferencesStore(() => storage);
    const unsubscribe = store.subscribe(() => {});

    store.reset();
    expect(store.getSnapshot()).toEqual(DEFAULT_PREFERENCES);
    expect(storage.values.get("loadout-grain")).toBe("animated");
    for (const key of ["loadout-hide-grid", "loadout-hide-ascii", "loadout-hide-mascot", "loadout-hide-markings"]) {
      expect(storage.values.get(key)).toBe("false");
    }
    unsubscribe();

    const restored = createDisplayPreferencesStore(() => storage);
    const unsubscribeRestored = restored.subscribe(() => {});
    expect(restored.getSnapshot()).toEqual(DEFAULT_PREFERENCES);
    unsubscribeRestored();
  });

  test("restores independently persisted decoration and grain choices", () => {
    const storage = memoryStorage();
    const first = createDisplayPreferencesStore(() => storage);
    const unsubscribe = first.subscribe(() => {});
    first.setPreference("hideGrid", true);
    first.setPreference("hideAscii", true);
    first.setPreference("grain", "still");
    unsubscribe();

    const restored = createDisplayPreferencesStore(() => storage);
    const unsubscribeRestored = restored.subscribe(() => {});
    expect(restored.getSnapshot()).toEqual({ ...DEFAULT_PREFERENCES, grain: "still", hideGrid: true, hideAscii: true });
    unsubscribeRestored();
  });

  test("retains in-memory changes when storage reads and writes throw", () => {
    const blockedStorage = {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); },
    };
    const store = createDisplayPreferencesStore(() => blockedStorage);
    let notifications = 0;
    const unsubscribe = store.subscribe(() => { notifications += 1; });

    store.setColorVision("protanopia");
    store.setTheme("light");

    expect(store.getSnapshot()).toEqual({ ...DEFAULT_PREFERENCES, theme: "light", colorVision: "protanopia" });
    expect(notifications).toBe(2);
    unsubscribe();
  });

  test("syncs valid preference changes and storage clears across tabs", () => {
    const storage = memoryStorage();
    const store = createDisplayPreferencesStore(() => storage);
    let notifications = 0;
    const unsubscribe = store.subscribe(() => { notifications += 1; });

    store.syncStorage("loadout-theme", "light");
    store.syncStorage("loadout-color-vision", "achromatopsia");
    store.syncStorage("loadout-reduce-motion", "true");
    expect(store.getSnapshot()).toEqual({ ...DEFAULT_PREFERENCES, theme: "light", colorVision: "achromatopsia", reduceMotion: true });
    expect(storage.values.size).toBe(0);

    store.syncStorage("loadout-color-vision", null);
    expect(store.getSnapshot()).toEqual({ ...DEFAULT_PREFERENCES, theme: "light", reduceMotion: true });
    expect(notifications).toBe(4);
    unsubscribe();
  });
});

describe("ambient koi preference", () => {
  test("is off by default and never turns on from an old Hide ASCII or Simplify decoration choice", () => {
    expect(DEFAULT_PREFERENCES.ambientKoi).toBe(false);
    const cases: Record<string, string>[] = [{}, { "loadout-hide-ascii": "true" }, { "loadout-hide-ascii": "false" }, { "loadout-simplify-decoration": "true" }];
    for (const initial of cases) {
      const storage = memoryStorage(initial);
      const store = createDisplayPreferencesStore(() => storage);
      const unsubscribe = store.subscribe(() => {});
      expect(store.getSnapshot().ambientKoi).toBe(false);
      expect(storage.values.has("loadout-ambient-koi")).toBe(false);
      unsubscribe();
    }
  });

  test("persists the opt-in separately from Hide ASCII drawings, and reset turns it off", () => {
    const storage = memoryStorage({ "loadout-hide-ascii": "true" });
    const first = createDisplayPreferencesStore(() => storage);
    const unsubscribe = first.subscribe(() => {});
    first.setPreference("ambientKoi", true);
    expect(storage.values.get("loadout-ambient-koi")).toBe("true");
    expect(first.getSnapshot()).toEqual({ ...DEFAULT_PREFERENCES, hideAscii: true, ambientKoi: true });
    unsubscribe();

    const restored = createDisplayPreferencesStore(() => storage);
    const unsubscribeRestored = restored.subscribe(() => {});
    expect(restored.getSnapshot().ambientKoi).toBe(true);
    expect(restored.getSnapshot().hideAscii).toBe(true);
    restored.reset();
    expect(restored.getSnapshot()).toEqual(DEFAULT_PREFERENCES);
    expect(storage.values.get("loadout-ambient-koi")).toBe("false");
    unsubscribeRestored();
  });

  test("syncs from another tab", () => {
    const store = createDisplayPreferencesStore(() => memoryStorage());
    const unsubscribe = store.subscribe(() => {});
    store.syncStorage("loadout-ambient-koi", "true");
    expect(store.getSnapshot().ambientKoi).toBe(true);
    store.syncStorage("loadout-ambient-koi", null);
    expect(store.getSnapshot().ambientKoi).toBe(false);
    unsubscribe();
  });
});
