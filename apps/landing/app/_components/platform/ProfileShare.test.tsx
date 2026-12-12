import { expect, mock, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";
import * as realReact from "react";

const hookValues: unknown[] = [];
let hookIndex = 0;

mock.module("react", () => ({
  ...realReact,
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
  useEffect: () => { hookIndex += 1; },
}));

const { ProfileShare } = await import("./ProfileShare");

type ElementProps = { children?: ReactNode; onClick?: () => Promise<void>; role?: string };

function findElement(node: ReactNode, predicate: (element: ReactElement<ElementProps>) => boolean): ReactElement<ElementProps> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (node === null || typeof node !== "object" || !("props" in node)) return null;

  const element = node as ReactElement<ElementProps>;
  if (predicate(element)) return element;
  return findElement(element.props.children, predicate);
}

function render() {
  hookIndex = 0;
  return ProfileShare();
}

test("shows visible feedback when the clipboard rejects a profile link", async () => {
  hookValues.length = 0;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { origin: "https://loadout.test", pathname: "/dashboard/profile" } },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { clipboard: { writeText: async () => { throw new Error("clipboard denied"); } } },
  });

  try {
    const tree = render();
    const copyButton = findElement(tree, (element) => element.props.children === "Copy profile link");
    expect(copyButton?.props.onClick).toBeTypeOf("function");
    await copyButton?.props.onClick?.();

    const updated = render();
    expect(findElement(updated, (element) => element.props.children === "Copy failed")).not.toBeNull();
    expect(findElement(updated, (element) => element.props.role === "status" && element.props.children === "Could not copy the link. Copy it from your address bar.")).not.toBeNull();
  } finally {
    const timer = hookValues[1] as { current: ReturnType<typeof setTimeout> | null } | undefined;
    if (timer?.current) clearTimeout(timer.current);
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  }
});
