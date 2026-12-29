"use client";

import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/app/_components/motion-preference";

// The dot screen on the sidebar. It runs a little past the sidebar's left and right edges and fades out there. The dots near the pointer lean away from it, grow and brighten, then settle back. Frames are drawn
// only while something is still moving, and with motion turned off the dots are drawn once and stay put. Decoration only: it takes no
// input, and shell.css sets how far it runs past the sheet and drops it for strong contrast, forced colours and Hide extra markings.
const GAP = 16;
const REACH = 96;
const PUSH = 9;
// The dots fade out over this many pixels at the left and at the right of the canvas.
const FADE = 88;

export function SideDots() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { paused } = useMotionPreference();

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const draw = canvas?.getContext("2d");
    if (!canvas || !host || !draw) return;

    let width = 0;
    let height = 0;
    let frame = 0;
    let colour = "";
    // Where the dots are leaning from (eased), where the pointer is, and how strongly it pulls (0 to 1).
    const at = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };
    let strength = 0;
    let wanted = 0;

    const paint = () => {
      draw.clearRect(0, 0, width, height);
      draw.fillStyle = colour;
      for (let y = GAP / 2; y < height; y += GAP) {
        for (let x = GAP / 2; x < width; x += GAP) {
          const dx = x - at.x;
          const dy = y - at.y;
          const distance = Math.hypot(dx, dy);
          const near = Math.max(0, 1 - distance / REACH) ** 2 * strength;
          const shift = distance > 0 ? (near * PUSH) / distance : 0;
          const side = Math.min(1, Math.max(0, Math.min(x, width - x) / FADE));
          // Eased at both ends, so the fade has no visible start or stop.
          draw.globalAlpha = (0.65 + near * 0.35) * side * side * (3 - 2 * side);
          draw.beginPath();
          draw.arc(x + dx * shift, y + dy * shift, 1.2 + near * 1.3, 0, Math.PI * 2);
          draw.fill();
        }
      }
    };

    const step = () => {
      at.x += (target.x - at.x) * 0.18;
      at.y += (target.y - at.y) * 0.18;
      strength += (wanted - strength) * 0.12;
      const settled = Math.abs(target.x - at.x) < 0.5 && Math.abs(target.y - at.y) < 0.5 && Math.abs(wanted - strength) < 0.01;
      if (settled) {
        at.x = target.x;
        at.y = target.y;
        strength = wanted;
      }
      paint();
      frame = settled ? 0 : requestAnimationFrame(step);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };

    const size = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      draw.setTransform(ratio, 0, 0, ratio, 0, 0);
      colour = getComputedStyle(canvas).color;
      paint();
    };

    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const box = canvas.getBoundingClientRect();
      target.x = event.clientX - box.left;
      target.y = event.clientY - box.top;
      // Coming in from outside, the dots start leaning where the pointer is, not where it last left.
      if (strength === 0) {
        at.x = target.x;
        at.y = target.y;
      }
      wanted = 1;
      wake();
    };
    const leave = () => {
      wanted = 0;
      wake();
    };

    const resize = new ResizeObserver(size);
    resize.observe(canvas);
    // A theme or colour-vision change swaps the dot colour.
    const theme = new MutationObserver(size);
    theme.observe(document.documentElement, { attributes: true });
    if (!paused) {
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerleave", leave);
    }
    size();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, [paused]);

  return <canvas ref={ref} className="pf-side-dots" aria-hidden="true" />;
}
