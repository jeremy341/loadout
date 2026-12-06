import type { Metadata } from "next";
import { PlatformNotFound } from "@/app/_components/platform/not-found/PlatformNotFound";

export const metadata: Metadata = { title: "Page not found - LOADOUT", robots: { index: false, follow: false } };

// A missing page inside the platform: the sidebar stays. Next.js sends the 404 status.
export default function NotFound() {
  return <PlatformNotFound variant="shell" />;
}
