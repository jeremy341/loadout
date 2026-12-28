import { isTrustedProxy } from "./client-ip";

// Same-origin check for cookie-authenticated writes. The Origin header (or, when a browser leaves it out, Referer) must match
// the request's scheme, host and port. Behind a configured reverse proxy, compare against its forwarded scheme and public Host;
// forwarded headers are never trusted on a direct connection. A request with neither origin header is refused.
// The proxy on a host can report "http" to a visitor who used https, so behind a trusted proxy the configured https addresses
// of the site and the review site count too, each only for a request addressed to that same host.
//
//   sameOrigin(request, env?) -> boolean
function isConfiguredOrigin(from: URL, host: string, env: Record<string, string | undefined>): boolean {
  if (from.protocol !== "https:" || from.host !== host.toLowerCase()) return false;
  const reviewHost = env.LOADOUT_REVIEW_HOST?.trim();
  return [env.NEXT_PUBLIC_LOADOUT_SITE_URL, reviewHost ? `https://${reviewHost}` : undefined].some((value) => {
    try {
      return new URL(value?.trim() ?? "").origin === from.origin;
    } catch {
      return false;
    }
  });
}

export function sameOrigin(request: Request, env: Record<string, string | undefined> = process.env): boolean {
  const source = request.headers.get("origin") ?? request.headers.get("referer");
  if (!source || source === "null") return false;
  try {
    const from = new URL(source);
    if (from.origin === "null" || from.username || from.password) return false;
    const own = new URL(request.url);
    if (from.origin === own.origin) return true;
    // A dev server puts "localhost" in request.url whatever address was asked for, so review.localhost would refuse its own page.
    // The browser sets Host to the address it asked, so compare with that. Local development only.
    const asked = request.headers.get("host");
    if (env.NODE_ENV !== "production" && own.hostname === "localhost" && asked && /\.localhost(:\d+)?$/i.test(asked) && from.origin === new URL(`${own.protocol}//${asked}`).origin) return true;
    if (!isTrustedProxy(env)) return false;

    const host = request.headers.get("host");
    if (host && isConfiguredOrigin(from, host, env)) return true;
    const protocol = request.headers.get("x-forwarded-proto")?.trim().toLowerCase();
    if (!host || (protocol !== "http" && protocol !== "https")) return false;
    const forwarded = new URL(`${protocol}://${host}`);
    if (forwarded.username || forwarded.password || forwarded.pathname !== "/" || forwarded.search || forwarded.hash) return false;
    return from.origin === forwarded.origin;
  } catch {
    return false;
  }
}
