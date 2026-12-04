"use client";

import { useDisplayPreferences } from "@/app/_components/display-preferences";
import { KoiPond } from "./KoiPond";

// The opt-in gate for the koi. Work screens are static, so the pond is mounted only when the person turned on "Ambient koi" in the
// display settings and has not chosen "Hide ASCII drawings", which always wins. Until then nothing is rendered: no canvas, and the
// engine script is never requested (KoiPond loads it only when it mounts).
export function AmbientKoi({ sidebar = true }: { sidebar?: boolean }) {
  const { ambientKoi, hideAscii } = useDisplayPreferences();
  if (!ambientKoi || hideAscii) return null;
  return <KoiPond sidebar={sidebar} />;
}
