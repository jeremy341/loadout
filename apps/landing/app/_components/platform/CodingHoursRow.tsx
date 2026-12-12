"use client";

import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { CODING_HOURS_COPY } from "@/lib/platform/build-checklist";

// The notice the Hackatime connection page sends back (?hackatime=...) is information when the account is connected, a warning otherwise.
export const hackatimeNoticeTone = (notice: string) => (notice.startsWith("Hackatime is connected") ? "info" : "warning");

// The line a failed lookup shows, with its retry as a text link. Shared by the waiting row and the connected panel.
export function FailedCheckLine({ busy = false, onTryAgain }: Readonly<{ busy?: boolean; onTryAgain?: () => void }>) {
  return (
    <p className="pf-hint pf-wiz-hours-failed">
      {CODING_HOURS_COPY.failed}{" "}
      <Button variant="text" loading={busy} loadingLabel="Trying again" onClick={onTryAgain}>{CODING_HOURS_COPY.retry}</Button>
    </p>
  );
}

// The coding-hours row on the links step while Hackatime is not connected. It is a neutral waiting row: it never blocks a step, never
// shows a number of hours, and never lists a project. A failed lookup shows the same row with a "Try again" link.
export function CodingHoursRow({
  lastCheckFailed = false,
  onTryAgain,
  notice = null,
}: Readonly<{ lastCheckFailed?: boolean; onTryAgain?: () => void; notice?: string | null }>) {
  return (
    <section className="pf-wiz-hk pf-wiz-hours" aria-labelledby="wiz-hours-heading">
      <h2 id="wiz-hours-heading">{CODING_HOURS_COPY.label}</h2>
      {notice ? <Callout tone={hackatimeNoticeTone(notice)}>{notice}</Callout> : null}
      <p className="pf-hint">{CODING_HOURS_COPY.waiting}</p>
      {lastCheckFailed ? <FailedCheckLine onTryAgain={onTryAgain} /> : null}
    </section>
  );
}
