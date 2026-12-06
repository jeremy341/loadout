import type { Metadata } from "next";
import { PlatformNotFound } from "@/app/_components/platform/not-found/PlatformNotFound";

export const metadata: Metadata = { title: "Page not found - LOADOUT", robots: { index: false, follow: false } };

// A missing page behind a focus task, such as Ship for a project that does not exist: no sidebar, like the task itself.
export default function NotFound() {
  return <PlatformNotFound variant="focus" />;
}
