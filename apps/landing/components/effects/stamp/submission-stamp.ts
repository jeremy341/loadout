// The focus page and the Ship tab share this handoff during client navigation. A marker that nothing picks up within the window is
// dropped, so a stamp cannot play on a plain visit later in the same session.
const MARKER_TTL_MS = 10_000;
let pending: { projectId: string; at: number } | undefined;

export function queueSubmissionStamp(projectId: string, now: number = Date.now()): void {
  pending = { projectId, at: now };
}

export function takeSubmissionStamp(projectId: string, now: number = Date.now()): boolean {
  if (!pending || pending.projectId !== projectId) return false;
  const fresh = now - pending.at <= MARKER_TTL_MS;
  pending = undefined;
  return fresh;
}
