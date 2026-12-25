"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Button, Callout } from "@/reviewer-dash/app/_ui/ui";

/** Seconds a verdict waits, with Undo, before it is sent. */
export const UNDO_SECONDS = 5;

function undoAnnouncement(undoLeft: number | null, undone: boolean): string {
  if (undoLeft !== null)
    return `Sending your verdict in ${UNDO_SECONDS} seconds. Nothing is posted or credited until then. Undo and Send now are available. Press Escape to undo.`;
  return undone ? "Verdict cancelled. Nothing was sent." : "";
}

function banLabel(pending: boolean, secondPass: boolean): string {
  if (pending) return secondPass ? "Banning…" : "Proposing ban…";
  return secondPass ? "Ban project" : "Propose ban";
}

// Approving a proposed ban only overturns it: the ship goes back to Second pass and nothing is credited.
function approveLabel(pending: boolean, secondPass: boolean, overturn: boolean): string {
  if (pending) return overturn ? "Overturning…" : "Approving…";
  if (overturn) return "Overturn ban";
  return secondPass ? "Approve & credit Ore" : "Approve";
}

type Props = {
  secondPass: boolean;
  /** The verdict is on a proposed ban. */
  overturn: boolean;
  /** False where a ban would always be refused (reviewGates.ts mayShowBan). */
  canBan: boolean;
  /** The verdict currently being submitted, or null when idle. */
  pendingVerdict: string | null;
  /** Seconds left before the verdict is sent, or null when no verdict is waiting. */
  undoLeft: number | null;
  undone: boolean;
  /** What approving does, in one line ("43h, 430 Ore, 430 Track XP"). */
  credit: ReactNode;
  /** The draft save status, shown while nothing is being sent. */
  saveLabel: string;
  saveTone?: "danger" | "success";
  /** An error to show next to the buttons (a failed check or a bounced submit). */
  error: string;
  errorId: string;
  errorRef: RefObject<HTMLDivElement | null>;
  /** The ship can't be claimed, so no verdict can be sent. */
  blocked: boolean;
  rowRef: RefObject<HTMLDivElement | null>;
  /** Runs on click, before the browser's own validation, and can cancel the submit. */
  onVerdictSelect: (verdict: string) => boolean;
  onUndo: () => void;
  onSendNow: () => void;
};

// The verdict bar: pinned to the bottom of the review panel so the buttons are in view whatever field the reviewer is on. It holds
// the save status or the send countdown, the error, the three verdicts and the key hints.
export function ReviewVerdictBar({
  secondPass,
  overturn,
  canBan,
  pendingVerdict,
  undoLeft,
  undone,
  credit,
  saveLabel,
  saveTone,
  error,
  errorId,
  errorRef,
  blocked,
  rowRef,
  onVerdictSelect,
  onUndo,
  onSendNow,
}: Props) {
  const busy = pendingVerdict !== null || blocked;
  // The countdown and its announcement are drawn in the review panel itself, outside the tab panels, so switching tabs never hides a
  // verdict that is about to be sent. Without a panel around the form they stay in the bar.
  const [panel, setPanel] = useState<Element | null>(null);
  useEffect(() => setPanel(rowRef.current?.closest("[data-review-panel]") ?? null), [rowRef]);
  // The button that was pressed is disabled now: put a keyboard or screen reader user on Undo, the first button of the countdown.
  const countdownRef = useRef<HTMLDivElement>(null);
  const counting = undoLeft !== null;
  useEffect(() => {
    if (counting) countdownRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [counting]);
  const announcement = (
    // Always mounted so a screen reader announces it. The message is said once, not on every tick of the countdown.
    <div role="status" aria-live="polite" className="sr-only">
      {undoAnnouncement(undoLeft, undone)}
    </div>
  );
  const countdown = counting ? (
    <div ref={countdownRef} className="rf-bar-status">
      <span aria-hidden="true" className="rf-bar-countdown">
        Sending your verdict in {undoLeft}s. Nothing is posted or credited until then.
      </span>
      <span className="rf-bar-actions">
        <Button type="button" variant="outline" size="sm" onClick={onUndo}>
          Undo
        </Button>
        <Button type="button" variant="success" size="sm" onClick={onSendNow}>
          Send now
        </Button>
      </span>
    </div>
  ) : null;
  const select = (verdict: string, e: React.MouseEvent) => {
    if (!onVerdictSelect(verdict)) e.preventDefault();
  };
  return (
    <div className="rf-bar" role="group" aria-label="Verdict">
      {error && (
        <div ref={errorRef} id={errorId} role="alert" tabIndex={-1} className="outline-none">
          <Callout tone="danger" icon="important">
            {error}
          </Callout>
        </div>
      )}
      {panel
        ? createPortal(
            <>
              {announcement}
              {countdown && (
                <div className="rf-bar" role="group" aria-label="Verdict countdown">
                  {countdown}
                </div>
              )}
            </>,
            panel,
          )
        : announcement}
      {(!panel && countdown) || (
        <div className="rf-bar-status">
          <span className="rf-bar-credit">{credit}</span>
          <span className="hc-save-status" data-tone={saveTone}>
            {saveLabel}
          </span>
        </div>
      )}
      <div ref={rowRef} className="rf-bar-row">
        <Button
          type="submit"
          name="verdict"
          value="approved"
          variant="success"
          disabled={busy}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          onClick={(e) => select("approved", e)}
        >
          {approveLabel(pendingVerdict === "approved", secondPass, overturn)}
        </Button>
        <Button
          type="submit"
          name="verdict"
          value="needs_changes"
          variant="outline"
          disabled={busy}
          aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
          onClick={(e) => select("needs_changes", e)}
        >
          {pendingVerdict === "needs_changes" ? "Sending back…" : "Request changes"}
        </Button>
        {/* The one ban path on the page. A first pass only proposes a ban; an owner's final pass bans. */}
        {canBan && (
          <Button
            type="submit"
            name="verdict"
            value="ban"
            variant="danger"
            size="sm"
            className="rf-ban"
            disabled={busy}
            onClick={(e) => select("ban", e)}
          >
            {banLabel(pendingVerdict === "ban", secondPass)}
          </Button>
        )}
      </div>
      <p className="rf-hints hc-caption" aria-hidden="true">
        <span className="rf-hint">
          <kbd className="hc-mono">Ctrl</kbd> <kbd className="hc-mono">Enter</kbd> {overturn ? "overturn ban" : "approve"}
        </span>
        <span className="rf-hint">
          <kbd className="hc-mono">Ctrl</kbd> <kbd className="hc-mono">Shift</kbd> <kbd className="hc-mono">Enter</kbd> request changes
        </span>
        <span className="rf-hint">
          <kbd className="hc-mono">N</kbd> note
        </span>
        <span className="rf-hint">
          <kbd className="hc-mono">T</kbd> then <kbd className="hc-mono">R</kbd> <kbd className="hc-mono">A</kbd> <kbd className="hc-mono">O</kbd>{" "}
          <kbd className="hc-mono">N</kbd> panels
        </span>
        {undoLeft !== null ? (
          <span className="rf-hint">
            <kbd className="hc-mono">Esc</kbd> undo
          </span>
        ) : null}
      </p>
    </div>
  );
}
