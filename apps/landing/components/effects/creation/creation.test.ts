import { describe, expect, test } from "bun:test";
import { clearCreation, readCreation, showCreation, subscribeCreation } from "./creation-store";
import { mountPencil } from "./pencil-scene";
import { loadScene } from "./scene-loader";
import { fitName, NAME_MAX_PX, NAME_MIN_PX, within, WRITE_MS } from "./timing";

describe("creation store", () => {
  test("keeps the trimmed name and falls back to untitled", () => {
    showCreation("  Löt-Station  ");
    expect(readCreation()?.title).toBe("Löt-Station");
    showCreation("   ");
    expect(readCreation()?.title).toBe("untitled");
  });

  test("a late clear from an earlier effect leaves the newer one showing", () => {
    showCreation("first");
    const first = readCreation()!.id;
    showCreation("second");
    clearCreation(first);
    expect(readCreation()?.title).toBe("second");
    clearCreation(readCreation()!.id);
    expect(readCreation()).toBeNull();
  });

  test("tells subscribers until they leave", () => {
    let calls = 0;
    const leave = subscribeCreation(() => {
      calls += 1;
    });
    showCreation("one");
    leave();
    showCreation("two");
    expect(calls).toBe(1);
    clearCreation(readCreation()!.id);
  });
});

describe("name fit", () => {
  test("keeps the largest size when the name fits", () => {
    expect(fitName(200, 300)).toEqual({ size: NAME_MAX_PX, oneLine: true });
  });

  test("shrinks to stay on one line", () => {
    const fit = fitName(400, 300);
    expect(fit.oneLine).toBe(true);
    expect(fit.size).toBeLessThan(NAME_MAX_PX);
    expect(fit.size).toBeGreaterThanOrEqual(NAME_MIN_PX);
  });

  test("wraps at the smallest size when one line would be too small", () => {
    expect(fitName(1400, 300)).toEqual({ size: NAME_MIN_PX, oneLine: false });
  });
});

describe("timing", () => {
  test("the writing takes between 0.9 and 1.2 seconds", () => {
    expect(WRITE_MS).toBeGreaterThanOrEqual(900);
    expect(WRITE_MS).toBeLessThanOrEqual(1200);
  });

  test("gives up on a slow or failed load", async () => {
    expect(await within(new Promise(() => {}), 5)).toBeNull();
    expect(await within(Promise.reject(new Error("offline")), 50)).toBeNull();
    expect(await within(Promise.resolve(3), 50)).toBe(3);
  });
});

describe("3D pencil", () => {
  test("is asked for once, however many ask", async () => {
    const first = loadScene();
    expect(loadScene()).toBe(first);
    expect(typeof (await first).mountPencil).toBe("function");
  });

  test("throws without WebGL and leaves the page as it was, so the flat pencil stays", () => {
    const had = Object.getOwnPropertyDescriptor(globalThis, "document");
    const added: unknown[] = [];
    Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => null }) } });
    try {
      const host = { appendChild: (node: unknown) => added.push(node) } as unknown as HTMLElement;
      const colours = { body: "", wood: "", graphite: "", ferrule: "", eraser: "" };
      expect(() => mountPencil(host, colours)).toThrow("WebGL is not available");
      expect(added).toEqual([]);
    } finally {
      if (had) Object.defineProperty(globalThis, "document", had);
      else delete (globalThis as { document?: unknown }).document;
    }
  });

  test("gives the WebGL context back when setup fails part way", () => {
    const had = Object.getOwnPropertyDescriptor(globalThis, "document");
    let released = 0;
    const added: unknown[] = [];
    // A context that exists but cannot be used, so the renderer throws while it is being built.
    const context = { getExtension: () => ({ loseContext: () => (released += 1) }) };
    Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => context }) } });
    const log = console.error;
    console.error = () => {};
    try {
      const host = { appendChild: (node: unknown) => added.push(node) } as unknown as HTMLElement;
      const colours = { body: "", wood: "", graphite: "", ferrule: "", eraser: "" };
      expect(() => mountPencil(host, colours)).toThrow();
      expect(released).toBe(1);
      expect(added).toEqual([]);
    } finally {
      console.error = log;
      if (had) Object.defineProperty(globalThis, "document", had);
      else delete (globalThis as { document?: unknown }).document;
    }
  });
});
