"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { rockBottomName } from "./rock-bottom-names";

const MAX = 80;
const subscribe = () => () => {};
const DEFAULT_LINE = "You dug past everything we built. The only way back is up.";

// "Nothing is down here at /the-path. You dug past everything we built. The only way back is up." The server does not
// know the address the visitor asked for, so the first render is "Nothing is down here." with the usual second sentence,
// and the browser adds the path once it has hydrated. A few names (rock-bottom-names.ts) swap the second sentence for a
// line of their own.
export function RockBottomLead() {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname, () => "");
  const shown = path.length > MAX ? `${path.slice(0, MAX - 1)}…` : path;
  const name = rockBottomName(path);
  return (
    <>
      Nothing is down here{shown && <> at <code className="rb-path">{shown}</code></>}.{" "}
      {name ? name.line : DEFAULT_LINE}
      {name?.link && <> <Link className="rb-meet" href={name.link.href}>{name.link.label}</Link></>}
    </>
  );
}
