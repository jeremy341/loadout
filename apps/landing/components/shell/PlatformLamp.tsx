"use client";

import { useEffect, useRef } from "react";

// The darker edges of a platform page and the lamp: a warm light that follows the pointer, with the page grid brighter inside it.
// lamp.css decides where each may show (theme, motion and contrast settings, pointer type); this only says where the pointer is.
// It writes straight to the two lit layers, so nothing re-renders, and it places them on each pointer event with no loop of its own.
export function PlatformLamp() {
  const light = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layers = () => [light.current, grid.current].filter((node): node is HTMLDivElement => node !== null);
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (light.current) light.current.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      grid.current?.style.setProperty("--pf-lamp-x", `${event.clientX}px`);
      grid.current?.style.setProperty("--pf-lamp-y", `${event.clientY}px`);
      for (const node of layers()) node.dataset.lit = "true";
    };
    const out = () => {
      for (const node of layers()) delete node.dataset.lit;
    };
    const root = document.documentElement;
    window.addEventListener("pointermove", follow, { passive: true });
    root.addEventListener("pointerleave", out);
    return () => {
      window.removeEventListener("pointermove", follow);
      root.removeEventListener("pointerleave", out);
    };
  }, []);

  return (
    <>
      <div className="pf-rim" aria-hidden="true" />
      <div className="pf-lamp-grid" ref={grid} aria-hidden="true" />
      <div className="pf-lamp" ref={light} aria-hidden="true" />
    </>
  );
}
