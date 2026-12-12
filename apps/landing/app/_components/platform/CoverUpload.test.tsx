import { expect, mock, test } from "bun:test";
import type { ReactElement, ReactNode } from "react";
import * as realReact from "react";
import { fetchStub } from "../../../lib/platform/fetch-stub.test-helper";

const stateWrites: unknown[] = [];

mock.module("react", () => ({
  ...realReact,
  useId: () => "cover-upload-test",
  useRef: <T,>(current: T) => ({ current }),
  useState: <T,>(initial: T) => [initial, (value: unknown) => stateWrites.push(value)],
}));
mock.module("next/navigation", () => ({ useRouter: () => ({ refresh: mock(() => {}) }) }));

const { CoverUpload } = await import("./CoverUpload");

function findRemoveButton(node: ReactNode): ReactElement<{ children?: ReactNode; onClick?: () => Promise<void> }> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRemoveButton(child);
      if (found) return found;
    }
    return null;
  }
  if (node === null || typeof node !== "object" || !("props" in node)) return null;

  const element = node as ReactElement<{ children?: ReactNode; onClick?: () => Promise<void> }>;
  if (element.props.children === "Remove cover") return element;
  return findRemoveButton(element.props.children);
}

test("reports a connection error when removing a cover fails", async () => {
  stateWrites.length = 0;
  const tree = CoverUpload({
    projectId: "project-1",
    title: "Project",
    enabled: true,
    cover: { id: "cover-1", width: 1600, height: 900 },
  });
  const removeButton = findRemoveButton(tree);
  expect(removeButton?.props.onClick).toBeTypeOf("function");

  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchStub(async () => {
    throw new Error("offline");
  });
  let rejected = false;
  try {
    await removeButton?.props.onClick?.();
  } catch {
    rejected = true;
  } finally {
    globalThis.fetch = originalFetch;
  }

  expect(rejected).toBe(false);
  expect(stateWrites).toContain("The cover could not be removed. Check your connection and try again.");
  expect(stateWrites).toContain(false);
});
