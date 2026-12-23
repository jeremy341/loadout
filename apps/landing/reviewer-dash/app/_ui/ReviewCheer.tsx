"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { takeReviewCheer } from "./cheerFlag";

// A short celebration after an approval is sent: one status line, a chime when "Review sound" is on and, when "Confetti" is on and the
// reader has not asked for less motion, ten small squares that fly out once for 900 ms. It never loops, never takes focus and never catches clicks. The status line is the message; the squares are
// decoration, so under prefers-reduced-motion they are not rendered at all. See .ulpi/design/reviewer-desk-staging-honesty.md section 7.
const SQUARES = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2;
  return { dx: Math.round(Math.cos(angle) * 64), dy: Math.round(Math.sin(angle) * 40 - 12), delay: (i % 3) * 40 };
});

const SHOW_MS = 4000;

// Two short rising notes, made in the browser so there is no sound file. Silent when the browser does not allow audio.
function chime(): void {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((frequency, i) => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const at = audio.currentTime + i * 0.09;
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.08, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      tone.connect(gain).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.18);
    });
    setTimeout(() => void audio.close(), 600);
  } catch {
    // no audio: the status line still says it
  }
}

export default function ReviewCheer({ confetti, sound }: { confetti: boolean; sound: boolean }) {
  const pathname = usePathname();
  const [shown, setShown] = useState<{ id: number; still: boolean } | null>(null);

  // The layout stays mounted across the redirect, so the pathname changing is the cue to look for the flag.
  useEffect(() => {
    if (!takeReviewCheer()) return;
    if (sound) chime();
    const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setShown({ id: Date.now(), still });
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
    // A setting changed mid-visit applies to the next approval, so only the address is watched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (!shown) return null;
  return (
    <div className="rv-cheer" role="status">
      {confetti && !shown.still && (
        <span className="rv-cheer-burst" aria-hidden="true">
          {SQUARES.map((s, i) => (
            <span
              key={`${shown.id}-${i}`}
              className="rv-cheer-square"
              style={{ "--dx": `${s.dx}px`, "--dy": `${s.dy}px`, animationDelay: `${s.delay}ms` } as React.CSSProperties}
            />
          ))}
        </span>
      )}
      <span className="rv-cheer-text">Verdict sent. Thank you.</span>
    </div>
  );
}
