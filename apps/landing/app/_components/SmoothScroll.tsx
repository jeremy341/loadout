"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import type Lenis from "lenis";
import { useDisplayPreferences } from "./display-preferences";
import { useMotionPreference } from "./motion-preference";

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const { paused } = useMotionPreference();
  const pathname = usePathname();
  const { nativeScroll } = useDisplayPreferences();

  useEffect(() => {
    if (pathname.startsWith("/docs")) return;
    if (paused || nativeScroll) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let active = true;
    let generation = 0;
    let lenis: Lenis | undefined;
    let observer: ResizeObserver | undefined;
    let frame = 0;
    function stop() {
      generation += 1;
      cancelAnimationFrame(frame);
      lenis?.destroy();
      observer?.disconnect();
      lenis = undefined;
    }
    async function syncPreference() {
      stop();
      const currentGeneration = generation;
      if (!active || preference.matches) return;
      let LenisConstructor: typeof Lenis;
      try {
        ({ default: LenisConstructor } = await import("lenis"));
      } catch {
        return;
      }
      if (!active || currentGeneration !== generation || preference.matches) return;
      // No extra anchor offset: Lenis already honours the page's scroll-padding-top, as native anchors do.
      lenis = new LenisConstructor({ anchors: true, duration: 0.7 });
      function raf(time: number) {
        lenis?.raf(time);
        frame = requestAnimationFrame(raf);
      }
      frame = requestAnimationFrame(raf);
      observer = new ResizeObserver(() => lenis?.resize());
      observer.observe(document.body);
    }
    syncPreference();
    preference.addEventListener("change", syncPreference);
    return () => {
      active = false;
      preference.removeEventListener("change", syncPreference);
      stop();
    };
  }, [pathname, paused, nativeScroll]);

  return <>{children}</>;
}
