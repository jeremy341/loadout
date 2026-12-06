"use client";

import { useSyncExternalStore } from "react";
import { displayPath } from "./map";

const subscribe = () => () => {};

// "Nothing is at /the-path." The server render does not know the address, so it says "this address" and the browser fills it in
// once it has hydrated (the same approach as the public 404).
export function AskedPath() {
  const path = useSyncExternalStore(subscribe, () => displayPath(window.location.pathname), () => "");
  return (
    <>
      Nothing is at {path ? <code className="pf-nf-path">{path}</code> : "this address"}.
    </>
  );
}
