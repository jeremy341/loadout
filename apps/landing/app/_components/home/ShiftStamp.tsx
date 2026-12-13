"use client";

import { useEffect, useRef, useState } from "react";
import { useDisplayPreferences } from "../display-preferences";
import { KONAMI, LOGO_TAPS, createSequenceMatcher, createTapCounter, secretKey } from "./secret-code";

// The shift stamp (.ulpi/design/mine-marker-pass.md): ↑ ↑ ↓ ↓ ← → ← → B A, or five taps on the header logo, presses a
// "Glück auf" ink stamp onto the middle of the homepage for about four seconds. It is decoration: aria-hidden, no
// pointer events, never focused, so the page keeps scrolling and taking clicks underneath. A status region says
// "Glück auf!" for screen readers. Escape or any click ends it early. Hide extra markings turns it off; Reduce motion
// keeps it but without movement (motion.css stops the animations).
const SHOW_MS = 3800;
const LEAVE_MS = 200;

type Phase = "off" | "on" | "leaving";

export function ShiftStamp() {
  const { hideMarkings } = useDisplayPreferences();
  const [shownPhase, setPhase] = useState<Phase>("off");
  // Turning Hide extra markings on while the stamp shows removes it at once.
  const phase: Phase = hideMarkings ? "off" : shownPhase;
  const hidden = useRef(hideMarkings);
  const visible = useRef(false);

  useEffect(() => {
    hidden.current = hideMarkings;
  }, [hideMarkings]);

  useEffect(() => {
    visible.current = phase !== "off";
  }, [phase]);

  useEffect(() => {
    const keys = createSequenceMatcher(KONAMI);
    const taps = createTapCounter(LOGO_TAPS);
    let leaveTimer = 0;
    let offTimer = 0;
    const clearTimers = () => { window.clearTimeout(leaveTimer); window.clearTimeout(offTimer); };
    const leave = () => {
      clearTimers();
      setPhase("leaving");
      offTimer = window.setTimeout(() => setPhase("off"), LEAVE_MS);
    };
    const show = () => {
      if (hidden.current) return;
      clearTimers();
      setPhase("on");
      leaveTimer = window.setTimeout(leave, SHOW_MS);
    };
    const dismiss = () => { if (visible.current) leave(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { dismiss(); return; }
      // Keys pressed inside an open dialog (the display settings) belong to the dialog.
      if (document.querySelector("dialog[open]")) return;
      const key = secretKey(event);
      if (key && keys.push(key)) show();
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      // The logo keeps doing its job (back to the top); counting its taps is all this adds.
      if (target?.closest(".nav a.logo") && taps.tap(event.timeStamp)) { show(); return; }
      dismiss();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      clearTimers();
    };
  }, []);

  return (
    <>
      <p className="hs-sr" role="status" lang="de">{phase === "on" ? "Glück auf!" : ""}</p>
      {phase !== "off" && (
        <div className="shift-stamp" data-leaving={phase === "leaving" ? "" : undefined} aria-hidden="true" lang="de">
          <span className="shift-stamp-ink">
            Glück auf
            <small>★ Schicht ★</small>
          </span>
        </div>
      )}
    </>
  );
}
