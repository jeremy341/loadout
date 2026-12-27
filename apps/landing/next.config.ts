import type { NextConfig } from "next";

// Headers every response carries. The directives here close framing, <base> hijacks and plugin embeds. The one iframe in the app
// is the reviewer README panel: a sandboxed srcDoc frame with no HTTP response of its own, so frame-ancestors 'none' does not
// affect it (reviewer-dash/app/_components/ReadmePanel.tsx).
//
// Production also restricts scripts to this origin. The app loads no third-party script and never calls eval, so only same-origin
// files and Next's inline bootstrap scripts can run; an injected <script src="https://evil"> is refused. 'unsafe-inline' stays for
// Next's bootstrap until a per-request nonce is wired through proxy.ts (that makes every page dynamic, so it is a separate change).
// Development keeps no script-src, because Next's dev server needs eval for hot reload.
const BASE_CONTENT_SECURITY_POLICY = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";
const CONTENT_SECURITY_POLICY =
  process.env.NODE_ENV === "production"
    ? `script-src 'self' 'unsafe-inline'; ${BASE_CONTENT_SECURITY_POLICY}`
    : BASE_CONTENT_SECURITY_POLICY;

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Only over HTTPS in production: sending it from http://localhost would pin the browser to https for that host.
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
];

// The review site has no sitemap. It shares this app, and proxy's matcher skips the static /sitemap.xml, so the review host's
// sitemap is blocked here instead. With LOADOUT_REVIEW_HOST set, only those exact hosts match; otherwise any
// "review." host matches in development, mirroring lib/reviewer/host.ts.
const reviewHosts = (process.env.LOADOUT_REVIEW_HOST ?? "")
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter((host) => host.length > 0);
const reviewHostPattern = reviewHosts.length
  ? `^(${reviewHosts.map((host) => host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?::\\d+)?$`
  : "^review\\.";

// The public journal link holds a secret in its address: it is never indexed, cached or sent on as a referrer. Listed after the
// general headers, so this Referrer-Policy wins.
const sharedJournalHeaders = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
];

// Pictures and fonts in public/ go out with "max-age=0" by default, so a browser asks about each one again on every visit. Files there
// can change under the same name, so they are kept for a day and then checked in the background. The shop pictures carry a hash of
// their content in the name (shop.test.ts checks it), so a changed picture is a new address and the old one can be kept for a year.
// Listed from general to specific: the last match wins.
const publicFileHeaders = [
  { source: "/:folder(loadout|fonts)/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
  { source: "/loadout/shop/:name.:hash([0-9a-f]{8}).webp", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
];

const nextConfig: NextConfig = {
  // Only the container image (apps/landing/Dockerfile) builds the self-contained server; Vercel and Nest builds are unchanged.
  ...(process.env.LOADOUT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  agentRules: false,
  // Reviewer notes take a screenshot of up to 3 MB through a server action.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      ...publicFileHeaders,
      ...["/journals/:path*", "/api/journals/:path*"].map((source) => ({ source, headers: sharedJournalHeaders })),
      // Signed-in pages and the member API answer differently per cookie. They must never be stored by a shared cache.
      ...["/dashboard/:path*", "/api/v1/me/:path*", "/review/:path*"].map((source) => ({
        source,
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" },
          { key: "Vary", value: "Cookie" },
        ],
      })),
    ];
  },
  async redirects() {
    return [
      // Community is one page. Each old address lands on its part of it; a leaderboard's ?range is carried over.
      { source: "/dashboard/community/goals", destination: "/dashboard/community#goals", permanent: true },
      { source: "/dashboard/community/events", destination: "/dashboard/community#events", permanent: true },
      { source: "/dashboard/community/events/:id", destination: "/dashboard/community#event-:id", permanent: true },
      { source: "/dashboard/community/show-and-tell/:path*", destination: "/dashboard/community#events", permanent: true },
      { source: "/dashboard/community/news", destination: "/dashboard/community#news", permanent: true },
      { source: "/dashboard/community/news/:id", destination: "/dashboard/community#news-:id", permanent: true },
      { source: "/dashboard/community/leaderboard", destination: "/dashboard/community#leaderboard", permanent: true },
      // The Suggestions board merged into Ideas. Its list and each old suggestion address land on the Ideas board.
      { source: "/dashboard/community/ideas/:path*", destination: "/dashboard/ideas", permanent: true },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: ["/sitemap.xml", "/docs/sitemap.xml"].map((source) => ({
        source,
        has: [{ type: "host" as const, value: reviewHostPattern }],
        destination: "/not-found",
      })),
    };
  },
};

export default nextConfig;
