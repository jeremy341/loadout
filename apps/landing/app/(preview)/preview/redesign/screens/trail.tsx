"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ProfileScreen from "./profile";
import ProjectScreen from "./project";
import ShopScreen from "./shop";
import "../trail.css";

// Puts an extra piece into a screen that is already drawn: before or after the first element the selector finds.
function Into({ target, where, children }: Readonly<{ target: string; where: "before" | "after" | "inside"; children: ReactNode }>) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const found = document.querySelector<HTMLElement>(target);
    if (!found) return;
    const node = document.createElement("div");
    node.style.display = "contents";
    if (where === "inside") found.append(node);
    else if (where === "before") found.before(node);
    else found.after(node);
    // One tick later, so the screen underneath has finished drawing.
    const ready = window.setTimeout(() => setHost(node), 0);
    return () => {
      window.clearTimeout(ready);
      node.remove();
    };
  }, [target, where]);
  return host ? createPortal(children, host) : null;
}

type Point = readonly [number, number];
// A smooth curve through the points, in the 0 to 100 box the line is stretched from.
const curve = (points: readonly Point[]) => points.slice(1).reduce((path, [x, y], index) => {
  const [px, py] = points[index];
  const mid = (px + x) / 2;
  return `${path} C ${mid} ${py}, ${mid} ${y}, ${x} ${y}`;
}, `M ${points[0][0]} ${points[0][1]}`);

function Line({ near, far }: Readonly<{ near: readonly Point[]; far: readonly Point[] }>) {
  return (
    <svg className="trail-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {near.length > 1 ? <path className="trail-near" d={curve(near)} /> : null}
      {far.length > 1 ? <path className="trail-far" d={curve(far)} /> : null}
    </svg>
  );
}

export function GoalTrail() {
  return (
    <div className="trail" data-trail="1">
      <ShopScreen />
      <Into target=".pf-shop-goal-progress" where="before">
        <div className="trail-goal" style={{ gridColumn: "1 / -1" }}>
          <Line near={[[0, 70], [30, 30], [62, 78], [80, 48]]} far={[[80, 48], [90, 28], [100, 50]]} />
          <span className="trail-stop" data-done style={{ left: "0%", top: "70%" }} />
          <span className="trail-stop" data-done style={{ left: "80%", top: "48%" }} />
          <span className="trail-you" style={{ left: "80%", top: "30%" }}>You · 385 Ore</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/loadout/shop/flipper-zero.b7c4a596.webp" alt="" />
        </div>
      </Into>
    </div>
  );
}

const SESSIONS: readonly { day: string; hours: string; at: Point }[] = [
  { day: "1 Dec", hours: "2 h", at: [0, 62] },
  { day: "3 Dec", hours: "3 h", at: [17, 30] },
  { day: "5 Dec", hours: "2 h", at: [34, 60] },
  { day: "8 Dec", hours: "3 h", at: [50, 24] },
  { day: "11 Dec", hours: "2.5 h", at: [67, 52] },
  { day: "27 Dec", hours: "2 h", at: [84, 26] },
];

export function JournalTrail() {
  return (
    <div className="trail" data-trail="2">
      <ProjectScreen />
      <Into target=".pf-wb-journal" where="before">
        <div className="trail-journal">
          <Line near={SESSIONS.map((session) => session.at)} far={[SESSIONS[SESSIONS.length - 1].at, [92, 58], [100, 34]]} />
          {SESSIONS.map((session) => (
            <span key={session.day}>
              <span className="trail-stop" data-done style={{ left: `${session.at[0]}%`, top: `${session.at[1]}%` }} />
              <span className="trail-label" style={{ left: `${session.at[0]}%`, top: `calc(${session.at[1]}% + 12px)` }}>{session.day} · {session.hours}</span>
            </span>
          ))}
          <span className="trail-stop" style={{ left: "100%", top: "34%" }} />
          <span className="trail-label" style={{ left: "100%", top: "calc(34% + 12px)" }}>Ship it</span>
        </div>
      </Into>
    </div>
  );
}

const TRACKS = [["Tools", 0], ["Systems", 5], ["Compute", 0], ["Hardware", 3]] as const;
const MILESTONES = [0, 5, 8, 11, 15, 18, 20];

export function LevelTrail() {
  return (
    <div className="trail" data-trail="3">
      <ProfileScreen />
      <Into target=".pf-pr-tabs" where="after">
        <div className="trail-levels">
          {TRACKS.map(([name, level], row) => {
            const points: Point[] = Array.from({ length: 21 }, (_, step) => [step * 5, 50 + Math.sin(step * 0.9 + row) * 26]);
            return (
              <div className="trail-track" key={name}>
                <span>{name}</span>
                <div>
                  <Line near={points.slice(0, level + 1)} far={points.slice(level)} />
                  {MILESTONES.map((mark) => <span key={mark} className="trail-stop" data-done={mark <= level && level > 0 ? true : undefined} style={{ left: `${points[mark][0]}%`, top: `${points[mark][1]}%` }} />)}
                </div>
                <span>LV.{level} of 20</span>
              </div>
            );
          })}
        </div>
      </Into>
    </div>
  );
}
