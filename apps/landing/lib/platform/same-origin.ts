import { isTrustedProxy } from "./client-ip";

// Same-origin check for cookie-authenticated writes. The Origin header (or, when a browser leaves it out, Referer) must match
// the request's scheme, host and port. Behind a configured reverse proxy, compare against its forwarded scheme and public Host;
// forwarded headers are never trusted on a direct connection. A request with neither origin header is refused.
//
//   sameOrigin(request, env?) -> boolean
export function sameOrigin(request: Request, env: Record<string, string | undefined> = process.env): boolean {
  const source = request.headers.get("origin") ?? request.headers.get("referer");
  if (!source || source === "null") return false;
  try {
    const from = new URL(source);
    if (from.origin === "null" || from.username || from.password) return false;
    if (from.origin === new URL(request.url).origin) return true;
    if (!isTrustedProxy(env)) return false;

    const host = request.headers.get("host");
    const protocol = request.headers.get("x-forwarded-proto")?.trim().toLowerCase();
    if (!host || (protocol !== "http" && protocol !== "https")) return false;
    const forwarded = new URL(`${protocol}://${host}`);
    if (forwarded.username || forwarded.password || forwarded.pathname !== "/" || forwarded.search || forwarded.hash) return false;
    return from.origin === forwarded.origin;
  } catch {
    return false;
  }
}
