"use client";

import { useLayoutEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../reduced-motion";
import { takeSavedJournalEntry } from "./saved-journal-entry";
import "./journal-tape.css";

// The strip lands only for a card that was just saved, and never when motion is reduced or paused. Otherwise it is simply there.
function shouldLand(arrived: boolean, reducedMotion: boolean): boolean {
  if (!arrived || reducedMotion) return false;
  return document.documentElement.dataset.motionPaused !== "true";
}

// The strip is always drawn in its final place. It lands only on the card whose entry was just saved; arrivalEntryId takes
// that one-use mark from the writer.
export function JournalTape({ justSaved = false, arrivalEntryId }: Readonly<{ justSaved?: boolean; arrivalEntryId?: string }>) {
  const tape = useRef<HTMLSpanElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useLayoutEffect(() => {
    const element = tape.current;
    if (!element) return;
    if (reducedMotion) delete element.dataset.landing;
    const arrived = takeSavedJournalEntry(arrivalEntryId);
    if (shouldLand(justSaved || arrived, reducedMotion)) element.dataset.landing = "";
  }, [justSaved, arrivalEntryId, reducedMotion]);

  return (
    <span
      ref={tape}
      className="pf-journal-tape"
      aria-hidden="true"
      onAnimationEnd={(event) => { delete event.currentTarget.dataset.landing; }}
    />
  );
}
