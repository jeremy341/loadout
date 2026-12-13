"use client";

// Scroll reveal ported from main (cd1834a): fades and slides a section up once it is in view, and
// can stagger the cards inside it. Content stays visible until hydration, with reduced motion, and when it is already
// on screen as the client takes over.

import { useMotionPreference } from "../motion-preference";
import { useEffect, useRef, useState } from "react";

export default function Reveal({ children, className = "", delay = 0, stagger = false }: { children: React.ReactNode; className?: string; delay?: number; stagger?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { paused: reduceMotion } = useMotionPreference();
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      // A section already on screen when the client takes over (a deep link, a reload part-way down) stays shown, in the
      // same render that arms the reveal, instead of hiding and sliding in again. Sections below it still reveal.
      const box = ref.current?.getBoundingClientRect();
      if (box && box.top < window.innerHeight - 48 && box.bottom > 0) setInView(true);
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element || reduceMotion) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      setInView(true);
      observer.disconnect();
    }, { rootMargin: "0px 0px -48px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [reduceMotion]);

  const show = !ready || reduceMotion || inView;
  return <div ref={ref} className={`reveal ${className}`} data-revealed={show} data-stagger={stagger || undefined}
    style={{ "--reveal-delay": show ? `${delay * 1000}ms` : "0ms" } as React.CSSProperties}>
    {children}
  </div>;
}
