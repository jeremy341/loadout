"use client";

import Link from "next/link";
import { docsBackFor } from "@/lib/platform/docs-layout";
import { useDocsOrigin } from "./docs-origin";

// The last link under a guide. A signed-in reader goes back to where they came from; a visitor goes back to the homepage.
export function DocsFinishLink({ embedded }: { embedded: boolean }) {
  const origin = useDocsOrigin();
  const back = docsBackFor(embedded ? "platform" : "public", origin);
  const home = back.href === "/";
  return <Link className="next" href={back.href}><span>FINISH</span><b>{embedded ? (home ? "Back to homepage" : "Back to projects") : "Return to LOADOUT"}</b></Link>;
}
