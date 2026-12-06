"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useMotionPreference } from "@/app/_components/motion-preference";
import { usePrefersReducedMotion } from "../reduced-motion";
import { startPlayback, type Path, type Phase } from "./creation-playback";
import type { Creation } from "./creation-store";
import { FlatPencil } from "./FlatPencil";
import { LEAVE_MS, WRITE_EASE, WRITE_MS } from "./timing";
import "./creation.css";

const TIMING = { "--pf-write-time": `${WRITE_MS}ms`, "--pf-leave-time": `${LEAVE_MS}ms`, "--pf-write-ease": WRITE_EASE } as CSSProperties;

// A paper slip on which a pencil writes the new project's name. It is decoration over the page the builder is already going to
// (which says in text that the project was created), so it is hidden from assistive technology and takes no pointer events.
// creation-playback.ts runs the writing; this component holds the elements and the state it reports into.
export function CreationSlip({ creation }: Readonly<{ creation: Creation }>) {
  const askedBySystem = usePrefersReducedMotion();
  const { paused } = useMotionPreference();
  const still = askedBySystem || paused;

  const stage = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const canvasHost = useRef<HTMLSpanElement>(null);
  const [phase, setPhase] = useState<Phase>("measuring");
  // Undefined until the name has been measured, so the pencil's room is part of that measurement.
  const [path, setPath] = useState<Path | null | undefined>(undefined);
  const [solid, setSolid] = useState(false);

  useEffect(
    () => startPlayback({ creation, still, refs: { stage, line, name, canvasHost }, set: { phase: setPhase, path: setPath, solid: setSolid } }),
    [creation, still],
  );

  const place = path ? ({ left: path.left, top: path.top, "--pf-pencil-travel": `${path.travel}px` } as CSSProperties) : undefined;

  return (
    <div className="pf pf-creation" data-testid="creation-effect" data-phase={phase} data-pencil={path === null ? "none" : solid ? "solid" : "flat"} aria-hidden="true" style={TIMING}>
      <div className="pf-creation-stage" ref={stage}>
        <div className="pf-creation-slip pf-paper">
          <p className="pf-creation-line" ref={line}>
            <span className="pf-creation-name" ref={name}>{creation.title}</span>
          </p>
        </div>
        <span className="pf-creation-pencil" style={place}>
          {solid ? null : <FlatPencil />}
          <span className="pf-creation-canvas" ref={canvasHost} />
        </span>
      </div>
    </div>
  );
}
