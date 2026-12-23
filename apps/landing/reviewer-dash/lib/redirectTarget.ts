// The address a redirect() thrown by a server action points at, or null for any other error. The desk's verdict action answers by
// redirecting (to the next ship, or back to the ship with ?error=), so both the form and the send-on-leave action read it from here.
export function redirectTarget(err: unknown): string | null {
  const digest = err && typeof err === "object" && "digest" in err ? err.digest : null;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT")) return null;
  return digest.split(";").slice(2, -2).join(";");
}

/** The ?error= message of that redirect, or null when there is none. */
export function redirectErrorMessage(err: unknown): string | null {
  const target = redirectTarget(err);
  if (target === null) return null;
  return new URL(target, "http://desk.invalid").searchParams.get("error");
}
