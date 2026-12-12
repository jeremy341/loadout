import { expect, mock, test } from "bun:test";

type Script = { src: string; async: boolean; onload: ((event: Event) => void) | null; onerror: ((event: Event) => void) | null; remove: () => void };

test("a failed ambient koi request can retry after a preference change", async () => {
  const previous = Object.fromEntries(["window", "document", "ResizeObserver", "MutationObserver"].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const scripts: Script[] = [];
  const refs = [
    { getBoundingClientRect: () => ({ width: 400, height: 800 }) },
    {},
  ];
  let refIndex = 0;
  let cleanup: (() => void) | undefined;
  let onMutation: MutationCallback | undefined;

  mock.module("react", () => ({
    useRef: () => ({ current: refs[refIndex++] }),
    useEffect: (effect: () => void | (() => void)) => { cleanup = effect() ?? undefined; },
  }));
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  mock.module("react/jsx-dev-runtime", () => ({ jsxDEV: jsx, Fragment: Symbol.for("react.fragment") }));
  mock.module("react/jsx-runtime", () => ({ jsx, jsxs: jsx, Fragment: Symbol.for("react.fragment") }));

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { pathname: "/dashboard/settings" }, matchMedia: () => ({ matches: false }) },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      documentElement: { dataset: {} },
      head: { appendChild: (script: Script) => scripts.push(script) },
      createElement: () => ({ src: "", async: false, onload: null, onerror: null, remove() {} }),
    },
  });
  Object.defineProperty(globalThis, "ResizeObserver", {
    configurable: true,
    value: class { observe() {} disconnect() {} },
  });
  Object.defineProperty(globalThis, "MutationObserver", {
    configurable: true,
    value: class {
      constructor(callback: MutationCallback) { onMutation = callback; }
      observe() {}
      disconnect() {}
    },
  });

  try {
    const { KoiPond } = await import("./KoiPond");
    KoiPond({});
    expect(scripts).toHaveLength(1);
    onMutation?.([], {} as MutationObserver);
    onMutation?.([], {} as MutationObserver);
    await Promise.resolve();
    expect(scripts).toHaveLength(1);

    scripts[0]?.onerror?.(new Event("error"));
    await Promise.resolve();
    onMutation?.([], {} as MutationObserver);
    await Promise.resolve();
    await Promise.resolve();

    expect(scripts).toHaveLength(2);
  } finally {
    cleanup?.();
    mock.restore();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
