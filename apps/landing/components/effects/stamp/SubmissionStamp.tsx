"use client";

import { useLayoutEffect, useRef } from "react";
import { usePrefersReducedMotion } from "../reduced-motion";
import { takeSubmissionStamp } from "./submission-stamp";
import "./submission-stamp.css";

export function SubmissionStamp({ arrivalProjectId }: Readonly<{ arrivalProjectId?: string }>) {
  const mark = useRef<HTMLSpanElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useLayoutEffect(() => {
    const element = mark.current;
    if (!element) return;
    if (reducedMotion) delete element.dataset.press;
    if (!arrivalProjectId || !takeSubmissionStamp(arrivalProjectId)) return;
    if (!reducedMotion && document.documentElement.dataset.motionPaused !== "true") {
      element.dataset.press = "";
    }
  }, [arrivalProjectId, reducedMotion]);

  return (
    <span
      ref={mark}
      className="pf-submission-stamp"
      aria-hidden="true"
      onAnimationEnd={(event) => { delete event.currentTarget.dataset.press; }}
    >
      Submitted
    </span>
  );
}
