import type { ReactElement } from "react";

/** The display name of a function component element, or "" for host elements and anything else. */
export function getChildComponentName(child: ReactElement) {
  const childType = child.type as { displayName?: string; name?: string };
  return typeof child.type === "function"
    ? childType.displayName || childType.name || ""
    : "";
}
