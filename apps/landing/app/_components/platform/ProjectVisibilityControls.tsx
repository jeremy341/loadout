"use client";

import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/InlineError";
import type { FormState } from "@/lib/platform/actions";
import { pinProject } from "@/lib/platform/profile-actions";
import { PinGlyph } from "./PinGlyph";

const idle: FormState = { status: "idle" };

type Props = {
  id: string;
  title: string;
  status: string;
  pinned: boolean;
  // How many projects are pinned in all (this one included when it is pinned), so a full strip can say why Pin is closed.
  pinnedCount: number;
  max: number;
};

// The one place a project is pinned or unpinned: the project's Settings tab. Every project is public, so there is no visibility
// control here and no Hidden option. Only an approved project can be pinned, and at most `max` at a time. The action runs on the
// server, the page refreshes in place, and one polite status line says what happened.
export function PinSetting({ id, title, status, pinned, pinnedCount, max }: Readonly<Props>) {
  const reasonId = useId();
  // A failure is an alert under the control; a save is one polite status line.
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: "", error: false });
  const [, run, pending] = useActionState(async (prev: FormState, data: FormData) => {
    const result = await pinProject(prev, data);
    if (result.status === "saved") setMessage({ text: pinned ? `Unpinned ${title}.` : `Pinned ${title}.`, error: false });
    else if (result.status === "error") setMessage({ text: result.message, error: true });
    else setMessage({ text: "", error: false });
    return result;
  }, idle);
  const notApproved = status !== "approved";
  const full = !pinned && pinnedCount >= max;
  const closed = !pinned && (notApproved || full);
  const reason = notApproved && !pinned ? "Only an approved project can be pinned." : full ? `${max} projects are pinned. Unpin one first.` : null;

  return (
    <section className="pf-op-section" aria-labelledby="pin-heading">
      <h2 id="pin-heading">Pin to profile</h2>
      <p className="pf-op-note">
        A pinned project shows first on your profile with a small pin. You can pin up to {max} approved projects. {pinnedCount} of {max} used.
      </p>
      <form action={run} className="pf-op-inline">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="pinned" value={pinned ? "false" : "true"} />
        <Button
          type="submit"
          aria-disabled={closed || pending ? true : undefined}
          aria-describedby={closed && reason ? reasonId : undefined}
          onClick={(event) => {
            if (closed || pending) event.preventDefault();
          }}
        >
          <PinGlyph />
          {pinned ? "Unpin" : "Pin to profile"}
        </Button>
        {closed && reason ? <span className="pf-hint" id={reasonId}>{reason}</span> : null}
      </form>
      {message.error ? (
        <InlineError>{message.text}</InlineError>
      ) : (
        <p className="pf-saved pf-op-saved" role="status">{message.text}</p>
      )}
    </section>
  );
}
