import { expect, mock, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";
import * as realReact from "react";

const hookValues: unknown[] = [];
let hookIndex = 0;
const markRead = mock(async (id: string) => {
  expect(id).toBe("notice-1");
  return { ok: false as const, message: "Could not mark this notification read. Try again." };
});

mock.module("react", () => ({
  ...realReact,
  useState: <T,>(initial: T) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = initial;
    return [hookValues[index] as T, (next: T | ((current: T) => T)) => {
      const current = hookValues[index] as T;
      hookValues[index] = typeof next === "function" ? (next as (current: T) => T)(current) : next;
    }];
  },
  useRef: <T,>(initial: T) => {
    const index = hookIndex++;
    if (!(index in hookValues)) hookValues[index] = { current: initial };
    return hookValues[index] as { current: T };
  },
  useTransition: () => {
    hookIndex += 1;
    return [false, (run: () => unknown) => { void run(); }];
  },
}));
mock.module("@/app/(platform)/dashboard/(shell)/notifications/actions", () => ({
  loadMoreNotifications: async () => ({ items: [], nextCursor: null }),
  markAllReadAction: async () => ({ ok: true as const }),
  markReadAction: (id: string) => markRead(id),
}));

const { NotificationsList } = await import("./NotificationsList");

type ElementProps = {
  children?: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
  role?: string;
  "data-unread"?: string;
};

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
  return NotificationsList({
    initialItems: [{
      id: "notice-1",
      title: "A project was approved",
      body: "",
      href: "/dashboard/projects/project-1",
      read: false,
      createdAt: "2026-12-10T12:00:00.000Z",
    }],
    initialCursor: null,
  });
}

test("restores an unread row when marking it read returns a failure", async () => {
  hookValues.length = 0;
  markRead.mockClear();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const dispatched: Event[] = [];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { dispatchEvent: (event: Event) => { dispatched.push(event); return true; } },
  });

  try {
    const link = findElement(render(), (element) => element.props.href === "/dashboard/projects/project-1");
    expect(link?.props.onClick).toBeTypeOf("function");
    link?.props.onClick?.();
    await Promise.resolve();

    const updated = render();
    expect(findElement(updated, (element) => element.props.className === "pf-nt-row")?.props["data-unread"]).toBe("true");
    expect(findElement(updated, (element) => element.props.role === "status")?.props.children).toBe("Could not mark this notification read. Try again.");
    expect(dispatched).toHaveLength(0);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
