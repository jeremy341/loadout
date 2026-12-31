"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

export type LevelInfo = {
  level: number;
  hours: number;
  state: "done" | "next" | "locked";
  // Reaching this level earns a Field Requisition.
  requisition: boolean;
  discount: string;
  fill: number;
  pendingFill: number;
};

const stateLabel = { done: "reached", next: "next level", locked: "locked" } as const;

// The twenty levels of one track, and a tag under the picked one saying what it takes and gives. The cells are buttons; the
// row is one tab stop (arrow keys, Home and End move along it and pick).
export function LevelStrip({ levels, start }: Readonly<{ levels: LevelInfo[]; start: number }>) {
  const [picked, setPicked] = useState(start + 1);
  const [stop, setStop] = useState(start);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = levels[picked - 1];

  function move(to: number) {
    const index = Math.min(levels.length - 1, Math.max(0, to));
    setStop(index);
    setPicked(index + 1);
    buttons.current[index]?.focus();
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    if (event.key === "ArrowRight") move(index + 1);
    else if (event.key === "ArrowLeft") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(levels.length - 1);
    else return;
    event.preventDefault();
  }

  return (
    <>
      <ol className="pf-strip-cells">
        {levels.map((entry, index) => (
          <li key={entry.level} data-state={entry.state} data-requisition={entry.requisition ? "true" : undefined}>
            <button
              type="button"
              className="pf-strip-cell"
              ref={(node) => {
                buttons.current[index] = node;
              }}
              tabIndex={index === stop ? 0 : -1}
              aria-pressed={entry.level === picked}
              aria-label={`Level ${entry.level}, ${entry.hours} ${entry.hours === 1 ? "hour" : "hours"}, ${stateLabel[entry.state]}${entry.requisition ? ", Field Requisition" : ""}`}
              onClick={() => {
                setStop(index);
                setPicked(entry.level);
              }}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {entry.state === "next" ? (
                <>
                  <span className="pf-strip-fill" style={{ width: `${entry.fill}%` }} aria-hidden="true" />
                  {entry.pendingFill > 0 ? <span className="pf-strip-pending" style={{ left: `${entry.fill}%`, width: `${entry.pendingFill}%` }} aria-hidden="true" /> : null}
                </>
              ) : null}
              {entry.requisition ? <span className="pf-strip-ticket" aria-hidden="true" /> : null}
            </button>
            <span className="pf-strip-num" aria-hidden="true">
              {entry.level}
            </span>
          </li>
        ))}
      </ol>

      {/* A tag that hangs under the picked cell: --at is that cell's centre along the row. */}
      <p className="pf-lv-line" aria-live="polite" aria-atomic="true" style={{ "--at": (picked - 0.5) / levels.length } as CSSProperties}>
        <b>LV.{shown.level}</b> {shown.hours} H, {shown.discount} off
      </p>
    </>
  );
}
