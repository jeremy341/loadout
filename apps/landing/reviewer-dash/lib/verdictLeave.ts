// A verdict waits a few seconds, with Undo, before it is sent. If the reviewer leaves the ship's screen in that time (Prev, Next, a
// link, a shortcut, the Back button) the verdict is sent then: only Undo cancels it. If the form goes away while the address stays the
// same, the ship changed under it (held, sent back, taken by someone else), so nothing is sent and the reviewer is told.
export type VerdictResult = { ok: true } | { ok: false; message: string };

export interface VerdictNotice {
  ok: boolean;
  shipId: number;
  message: string;
}

export const CHANGED_UNDER_FORM = "The ship changed while your verdict was waiting, so it was not sent. Open it again to see where it stands.";

export async function settleLeftVerdict(options: {
  shipId: number;
  /** The address the form was opened on, and the address now. */
  openedAt: string;
  now: string;
  /** Resolves once the claim the verdict needs is held, false when it was refused. */
  claim: Promise<boolean>;
  send: () => Promise<VerdictResult>;
}): Promise<VerdictNotice> {
  const { shipId, openedAt, now, claim, send } = options;
  if (openedAt === now) return { ok: false, shipId, message: CHANGED_UNDER_FORM };
  if (!(await claim)) return { ok: false, shipId, message: "This ship could not be claimed, so your verdict was not sent." };
  const result = await send();
  return result.ok ? { ok: true, shipId, message: "Verdict sent." } : { ok: false, shipId, message: result.message };
}
