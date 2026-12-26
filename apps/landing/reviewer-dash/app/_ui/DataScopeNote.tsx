"use client";

import { createContext, useContext, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { publicPath } from "@/lib/reviewer/host";
import { visibleNote } from "./dataScope";

// Whether this server can list invented rows. The layout sets it; without a layout the warning shows, never the other way round.
const SampleRows = createContext(true);

export function SampleRowsProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <SampleRows.Provider value={on}>{children}</SampleRows.Provider>;
}

// One short line under a page's title, only where the rows may be invented (or the page only reads). The label is a word, never colour alone.
export default function DataScopeNote() {
  const scope = visibleNote(publicPath(usePathname()), useContext(SampleRows));
  if (!scope) return null;
  return (
    <p className="rv-data-scope" data-scope={scope.kind}>
      <strong>{scope.label}.</strong> {scope.text}
    </p>
  );
}
