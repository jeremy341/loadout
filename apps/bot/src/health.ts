// The small HTTP server the bot keeps for its host: GET /health answers {"ok":true}, for a Kubernetes liveness or readiness probe.
// Slack traffic never uses it; events, interactivity and commands arrive over Socket Mode. Anything else is a 404.
// API: healthResponse(request) -> Response, startHealthServer(port) -> { stop() }.
const READS = new Set(["GET", "HEAD"]);

export function healthResponse(request: Request): Response {
  if (new URL(request.url).pathname === "/health" && READS.has(request.method)) {
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  }
  return new Response("Not found", { status: 404 });
}

export function startHealthServer(port: number): { stop(): void } {
  const server = Bun.serve({ port, fetch: healthResponse });
  return { stop: () => void server.stop() };
}
