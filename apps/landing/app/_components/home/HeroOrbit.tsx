"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMotionPreference } from "../motion-preference";
import { PRIZE_PHOTOS, type PrizePhoto } from "./prize-photos";
import { StickerImage } from "./StickerImage";

// The hero's right side (Owner, 20 Dec 2026): the planned prizes ride one spiral path around a tilted ball. Each prize sits
// on a helix drawn over a sphere (its longitude advances STEP radians per prize while its latitude climbs from south to
// north), the whole ball turns on its own, and the path is drawn faintly behind them, brighter on the near side. Nearer
// items are larger, brighter and on top; farther ones are smaller and fade back. Drag to spin it (it keeps a little
// momentum), move the pointer up or down to tip it, hover to slow it, or use the arrow keys on the focused ball.
//
// Everything that moves is written straight to the DOM each frame, so React renders once; the only state is which prize
// is at the front, for the caption. With motion off (system reduced motion or the site's Reduce motion setting) the ball
// stays still at a fixed, readable pose and takes no pointer input.
export type Gear = { photo: PrizePhoto; width: number; height: number; label: string; ore: string };

const STEP = 2.4; // radians of longitude between neighbouring prizes
const SPREAD = 0.78; // latitude, in radians either side of the equator
const TILT = -0.3; // the ball is seen from slightly above, so near items sit lower
const SPIN = 0.24; // resting turn rate, radians per second
const SLOW = 0.05; // turn rate while hovered
const REST_ANGLE = 0.55;
const SAMPLES = 120;
const DEFAULT = { rx: 150, ry: 190 };

type Point = { x: number; y: number; d: number; z: number };
// How the ball sits: how far it has turned, how far it is tipped, and its two radii in pixels.
type Pose = { angle: number; tilt: number; rx: number; ry: number };

// A point on the helix at s (0 to 1) for a ball of count prizes in the given pose.
function helix(s: number, count: number, { angle, tilt, rx, ry }: Pose): Point {
  const theta = s * (count - 1) * STEP + angle;
  const phi = (s - 0.5) * 2 * SPREAD;
  const x = rx * Math.cos(phi) * Math.sin(theta);
  const y0 = ry * Math.sin(phi);
  const z0 = rx * Math.cos(phi) * Math.cos(theta);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const z = y0 * sin + z0 * cos;
  return { x, y: y0 * cos - z0 * sin, z, d: (z / rx + 1) / 2 };
}

function place(point: Point) {
  const scale = 0.5 + 0.56 * point.d;
  return {
    transform: `translate(-50%, -50%) translate3d(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${(point.x / 22).toFixed(1)}deg)`,
    opacity: (0.42 + 0.58 * point.d).toFixed(2),
    zIndex: String(Math.round(point.d * 100)),
  };
}

const xy = (point: Point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;

// The faint path behind the prizes, split into the half on the near side of the ball and the half behind it. Where the path
// crosses from one side to the other, the new half starts from the last point of the old one so the two meet.
function guidePaths(count: number, pose: Pose) {
  const paths = { front: "", back: "" };
  let previous: Point | null = null;
  for (let step = 0; step <= SAMPLES; step++) {
    const point = helix(step / SAMPLES, count, pose);
    const side = point.z >= 0 ? "front" : "back";
    const continues = previous !== null && previous.z >= 0 === point.z >= 0;
    paths[side] += continues ? `L${xy(point)}` : `M${xy(previous ?? point)}L${xy(point)}`;
    previous = point;
  }
  return paths;
}

export function HeroOrbit({ gear }: { gear: readonly Gear[] }) {
  const { paused } = useMotionPreference();
  const root = useRef<HTMLDivElement>(null);
  const guide = useRef<SVGSVGElement>(null);
  const frontPath = useRef<SVGPathElement>(null);
  const backPath = useRef<SVGPathElement>(null);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const order = useRef<number[]>([]);
  const [front, setFront] = useState(0);
  const count = gear.length;

  // The turn the ball is at, how fast it is being pushed, and where the pointer is tipping it.
  const live = useRef({ angle: REST_ANGLE, kick: 0, tilt: 0, tiltTarget: 0, hover: false, focus: false, drag: false, rx: DEFAULT.rx, ry: DEFAULT.ry, front: 0 });

  const draw = useCallback(() => {
    const s = live.current;
    const tilt = TILT + s.tilt;
    const points = items.current.slice(0, count).map((_, index) => helix(count === 1 ? 0 : index / (count - 1), count, { ...s, tilt }));
    points.forEach((point, index) => {
      const el = items.current[index];
      if (!el) return;
      const { transform, opacity } = place(point);
      el.style.transform = transform;
      el.style.opacity = opacity;
    });
    // Far to near. The z-index is each prize's place in that order and is written only when two prizes trade places: a new z-index
    // makes the browser sort and assemble the page's layers again, which a turning ball would otherwise ask for on every frame.
    const farToNear = points.map((_, index) => index).sort((a, b) => points[a].d - points[b].d);
    farToNear.forEach((index, rank) => {
      const el = items.current[index];
      if (!el || order.current[index] === rank) return;
      order.current[index] = rank;
      el.style.zIndex = String(rank);
    });
    const best = farToNear[farToNear.length - 1] ?? s.front;
    const paths = guidePaths(count, { ...s, tilt });
    frontPath.current?.setAttribute("d", paths.front);
    backPath.current?.setAttribute("d", paths.back);
    if (best !== s.front) { s.front = best; setFront(best); }
  }, [count]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const s = live.current;
    const size = () => {
      s.rx = el.clientWidth * 0.37;
      s.ry = el.clientHeight * 0.31;
      guide.current?.setAttribute("viewBox", `${-el.clientWidth / 2} ${-el.clientHeight / 2} ${el.clientWidth} ${el.clientHeight}`);
      draw();
    };
    size();
    const observer = new ResizeObserver(size);
    observer.observe(el);
    if (paused) return () => observer.disconnect();

    let frame = 0;
    let last = performance.now();
    let visible = true;
    let speed = SPIN;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = s.hover || s.focus || s.drag ? SLOW : SPIN;
      speed += (target - speed) * Math.min(1, dt * 3);
      if (!s.drag) s.angle += (speed + s.kick) * dt;
      s.kick *= Math.exp(-dt * 2.4);
      s.tilt += (s.tiltTarget - s.tilt) * Math.min(1, dt * 4);
      draw();
      frame = visible ? requestAnimationFrame(tick) : 0;
    };
    const stopped = () => frame === 0;
    const onScreen = () => visible && !document.hidden;
    const resume = () => {
      if (!stopped()) return;
      if (!onScreen()) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const view = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) resume(); }, { threshold: 0 });
    view.observe(el);
    document.addEventListener("visibilitychange", resume);
    resume();

    let lastX = 0;
    let lastT = 0;
    const down = (event: PointerEvent) => {
      s.drag = true; lastX = event.clientX; lastT = event.timeStamp; s.kick = 0;
      el.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (event.pointerType !== "touch") s.tiltTarget = ((event.clientY - rect.top) / rect.height - 0.5) * 0.5;
      if (!s.drag) return;
      const dx = event.clientX - lastX;
      const dt = Math.max(1, event.timeStamp - lastT) / 1000;
      s.angle += dx * 0.009;
      s.kick = Math.max(-5, Math.min(5, (dx * 0.009) / dt));
      lastX = event.clientX; lastT = event.timeStamp;
    };
    const up = () => { s.drag = false; };
    const enter = (event: PointerEvent) => { if (event.pointerType !== "touch") s.hover = true; };
    const leave = () => { s.hover = false; s.tiltTarget = 0; };
    const key = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") { s.kick -= 2.2; event.preventDefault(); }
      if (event.key === "ArrowRight") { s.kick += 2.2; event.preventDefault(); }
    };
    const focus = () => { s.focus = true; };
    const blur = () => { s.focus = false; };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("keydown", key);
    el.addEventListener("focus", focus);
    el.addEventListener("blur", blur);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      view.disconnect();
      document.removeEventListener("visibilitychange", resume);
      for (const [name, handler] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["pointerenter", enter], ["pointerleave", leave], ["keydown", key], ["focus", focus], ["blur", blur]] as const) el.removeEventListener(name, handler as EventListener);
    };
  }, [draw, paused]);

  const rest: Pose = { angle: REST_ANGLE, tilt: TILT, ...DEFAULT };
  const initial = gear.map((_, index) => place(helix(count === 1 ? 0 : index / (count - 1), count, rest)));
  const initialPaths = guidePaths(count, rest);
  const named = gear[front] ?? gear[0];

  return (
    <div className="zorbit" ref={root} tabIndex={paused ? undefined : 0} role="group" aria-roledescription="rotating gear" aria-label={paused ? "Gear you could build toward" : "Gear you could build toward. Drag or use the arrow keys to turn it."} data-still={paused ? "true" : "false"}>
      <svg className="zorbit-guide" ref={guide} viewBox="-220 -245 440 490" aria-hidden="true">
        <path className="zorbit-back" ref={backPath} d={initialPaths.back} />
        <path className="zorbit-front" ref={frontPath} d={initialPaths.front} />
      </svg>
      <ul className="zorbit-list">
        {gear.map((item, index) => (
          <li key={item.photo} ref={(node) => { items.current[index] = node; }} style={initial[index]}>
            <StickerImage className="zsticker" src={PRIZE_PHOTOS[item.photo]} alt={item.label} width={item.width} height={item.height} sizes="(min-width: 1400px) 210px, (min-width: 900px) 180px, 150px" priority={index < 2} draggable={false} />
          </li>
        ))}
      </ul>
      <p className="zorbit-cap" aria-hidden="true">
        {named.label} <b>{named.ore} Ore</b>
      </p>
    </div>
  );
}
