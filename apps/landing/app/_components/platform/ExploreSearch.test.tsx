import { expect, mock, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";
import * as realReact from "react";

const hookValues: unknown[] = [];
let hookIndex = 0;
const router = { replace: mock(() => {}), push: mock(() => {}) };

mock.module("react", () => ({
  ...realReact,
  useId: () => `explore-search-${hookIndex++}`,
  useState: <T,>(initial: T) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = initial;
    return [hookValues[index] as T, (value: unknown) => { hookValues[index] = value; }];
  },
  useRef: <T,>(initial: T) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = { current: initial };
    return hookValues[index] as { current: T };
  },
  useTransition: () => {
    hookIndex += 1;
    return [false, (run: () => void) => run()];
  },
  useOptimistic: <T,>(initial: T) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = initial;
    return [hookValues[index] as T, (value: T) => { hookValues[index] = value; }];
  },
  useEffect: () => { hookIndex += 1; },
}));
mock.module("next/navigation", () => ({ useRouter: () => router }));

const { ExploreSearch } = await import("./ExploreSearch");

type SearchProps = { label?: string; value?: string; onValueChange?: (value: string) => void; saved?: { href: string } };

function findSearch(node: ReactNode): ReactElement<SearchProps & { children?: ReactNode }> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findSearch(child);
      if (found) return found;
    }
    return null;
  }
  if (node === null || typeof node !== "object" || !("props" in node)) return null;

  const element = node as ReactElement<SearchProps & { children?: ReactNode }>;
  if (element.props.label === "Search") return element;
  return findSearch(element.props.children);
}

function render() {
  hookIndex = 0;
  return ExploreSearch({ q: "old query", track: null, saved: false, savedCount: 1 });
}

test("keeps the typed query when opening Saved before the route updates", () => {
  hookValues.length = 0;
  const initial = findSearch(render());
  initial?.props.onValueChange?.("new term");

  const updated = findSearch(render());
  expect(updated?.props.saved?.href).toBe("/dashboard/explore?q=new+term&saved=1");
});
