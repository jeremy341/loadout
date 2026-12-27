"use client";

import { useEffect, useRef } from "react";
import { useDisplayPreferences } from "../display-preferences";
import { useMotionPreference } from "../motion-preference";
import { createSolid, type Solid, type SolidShape } from "./ascii-solid";
import { setText } from "./set-text";

// Decorative ASCII drawing with a cursor "flashlight", as on the Stasis homepage:
// a faint base layer plus a brighter copy revealed by a radial mask that follows the pointer.
// The pointer position goes into CSS variables, so moving the mouse never re-renders React. The brighter copy is only drawn and
// updated while the pointer is within reach of the field (data-lit), since its mask shows nothing of it otherwise.
// With `solid`, the drawing is a solid that turns, drawn as text (ascii-solid.ts). The still drawing in `html` stays as the first
// paint, before the solid has loaded and if it cannot be.
const REACH = 150; // px, the radius of the flashlight's mask in home.css

export function AsciiField({ html, side = "right", top, solid }: { html: string; side?: "left" | "right"; top?: string; solid?: { shape: SolidShape; cols: number; rows: number } }) {
  const { paused } = useMotionPreference();
  const { hideAscii } = useDisplayPreferences();
  const ref = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLPreElement>(null);
  const litRef = useRef<HTMLPreElement>(null);
  const shape = solid?.shape;
  const cols = solid?.cols ?? 0;
  const rows = solid?.rows ?? 0;

  // The turning solid. It draws only while the field is on screen and the tab is visible, about 20 times a second. With motion paused
  // (or reduced), it draws one still frame at a slight turn and stops. The solid is made the first time the field
  // comes near the screen, so a field that stays off screen, or is hidden on a narrow window, costs nothing.
  useEffect(() => {
    const field = ref.current;
    if (!field || !shape || hideAscii) return;
    let stopped = false;
    let frameId = 0;
    let visible = false;
    let requested = false;
    let current: Solid | null = null;
    let angle = 0.6;
    let last = 0;
    const show = (text: string) => {
      if (baseRef.current) setText(baseRef.current, text);
      if (litRef.current && field.dataset.lit !== undefined) setText(litRef.current, text);
    };
    const tick = (now: number) => {
      frameId = 0;
      if (stopped || !current || !visible || document.hidden) return;
      if (now - last >= 50) {
        angle += ((now - last) / 1000) * 0.7;
        last = now;
        show(current.frame(angle));
      }
      frameId = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!frameId && !stopped && current && visible && !paused) {
        last = performance.now();
        frameId = requestAnimationFrame(tick);
      }
    };
    const load = () => {
      if (requested) return;
      requested = true;
      createSolid(shape, cols, rows).then((made) => {
        if (stopped) return;
        current = made;
        show(made.frame(angle));
        start();
      }).catch(() => undefined);
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) start(); }, { rootMargin: "80px" });
    observer.observe(field);
    // Loading starts further out than drawing, so the solid has taken over from the still drawing before the field scrolls in.
    const nearby = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { nearby.disconnect(); load(); } }, { rootMargin: "600px" });
    nearby.observe(field);
    const onVisibility = () => { if (!document.hidden) start(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      cancelAnimationFrame(frameId);
      observer.disconnect();
      nearby.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [shape, cols, rows, paused, hideAscii]);

  useEffect(() => {
    const field = ref.current;
    if (!field) return;
    if (paused || hideAscii) return;
    let frame = 0;
    let pointerX = 0;
    let pointerY = 0;
    let onScreen = false;
    const observer = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
    observer.observe(field);
    // The copy skips updates while it is dark, so it catches up with the base before it lights.
    const light = () => {
      if (field.dataset.lit !== undefined) return;
      if (baseRef.current && litRef.current) setText(litRef.current, baseRef.current.textContent ?? "");
      field.dataset.lit = "";
    };
    const onPointerMove = (event: PointerEvent) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (frame || !onScreen) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = field.getBoundingClientRect();
        const near = pointerX > rect.left - REACH && pointerX < rect.right + REACH && pointerY > rect.top - REACH && pointerY < rect.bottom + REACH;
        if (!near) { delete field.dataset.lit; return; }
        light();
        field.style.setProperty("--mx", `${pointerX - rect.left}px`);
        field.style.setProperty("--my", `${pointerY - rect.top}px`);
      });
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      cancelAnimationFrame(frame);
      observer.disconnect();
      delete field.dataset.lit;
    };
  }, [paused, hideAscii]);

  if (hideAscii) return null;

  return (
    <div ref={ref} className={solid ? `ar ar-${side} ar-solid` : `ar ar-${side}`} style={top ? { top } : undefined} aria-hidden="true">
      <pre ref={baseRef} className="ar-base" dangerouslySetInnerHTML={{ __html: html }} />
      <pre ref={litRef} className="ar-lit" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
