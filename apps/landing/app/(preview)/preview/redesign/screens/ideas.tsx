"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import ProfileScreen from "./profile";
import ProjectScreen from "./project";
import ProjectsScreen from "./projects";
import ShopScreen from "./shop";
import "../ideas.css";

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

export function PathIdea() {
  return (
    <div className="idea" data-idea="1">
      <ProjectScreen />
      <Into target=".pf-show-head" where="after">
        <ol className="idea-path" aria-label="Where this project stands">
          <li data-state="done"><span className="n">STEP 01 ✓</span><b>Build and log</b><span>14.5 h in 6 entries</span></li>
          <li data-state="now"><span className="n">STEP 02</span><b>Ship it</b><span>1 thing left to add</span></li>
          <li><span className="n">STEP 03</span><b>Review</b><span>The team checks it</span></li>
          <li><span className="n">STEP 04</span><b>Earn Ore</b><span>10 Ore per approved hour</span></li>
        </ol>
      </Into>
    </div>
  );
}

export function TagIdea() {
  return (
    <div className="idea" data-idea="2">
      <ShopScreen />
    </div>
  );
}

export function PitIdea() {
  return (
    <div className="idea" data-idea="3">
      <ProfileScreen />
      <Into target=".pf-pr" where="before">
        <div className="idea-pit">
          <b>−38 M</b>
          <span><span lang="de">1. Sohle</span><br />Your depth</span>
        </div>
      </Into>
    </div>
  );
}

export function StampIdea() {
  return (
    <div className="idea" data-idea="4">
      <ProjectsScreen />
      <Into target=".pf-sg-grid > li:nth-child(2)" where="inside">
        <div className="idea-stamp" aria-hidden="true" lang="de"><b>Geprüft</b><small>★ Revier ★</small></div>
      </Into>
    </div>
  );
}
