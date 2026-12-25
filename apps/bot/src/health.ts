// The small HTTP server the bot keeps for its host. Slack traffic never uses it; events, interactivity and commands arrive over
// Socket Mode, so these routes report whether that connection is up.
//   GET /health (liveness)   200 while Slack is connected or has been gone for less than SLACK_OUTAGE_MS, so a routine reconnect
//                            never restarts the container; 503 after that.
//   GET /ready (readiness)   200 only while Slack is connected.
// Both answer {"ok":…,"slack":"connected"|"reconnecting"|"disconnected"}. Anything else is a 404.
// API: trackSlack(socket, now?) -> SlackLink, healthResponse(request, downSince, now) -> Response,
//      startHealthServer(port, slack) -> { stop() }.
const READS = new Set(["GET", "HEAD"]);

// How long Slack may be gone before liveness fails. The client reconnects in seconds; this is for one that has stopped trying.
export const SLACK_OUTAGE_MS = 5 * 60_000;

// The Socket Mode client's lifecycle events. "close" is the socket going away; the rest are its ways back and out.
export type SlackSocket = { on(event: string, listener: () => void): unknown };
export type SlackLink = { downSince(): number | null };
const DOWN_EVENTS = ["close", "connecting", "reconnecting", "disconnecting", "disconnected"] as const;

// Down until Slack says hello; a run of retries counts from the first moment the connection was lost.
export function trackSlack(socket: SlackSocket, now: () => number = Date.now): SlackLink {
  let downSince: number | null = now();
  socket.on("connected", () => {
    downSince = null;
  });
  for (const event of DOWN_EVENTS) {
    socket.on(event, () => {
      downSince ??= now();
    });
  }
  return { downSince: () => downSince };
}

type SlackState = "connected" | "reconnecting" | "disconnected";

function slackState(downSince: number | null, now: number): SlackState {
  if (downSince === null) return "connected";
  return now - downSince < SLACK_OUTAGE_MS ? "reconnecting" : "disconnected";
}

export function healthResponse(request: Request, downSince: number | null, now: number): Response {
  const path = new URL(request.url).pathname;
  if ((path !== "/health" && path !== "/ready") || !READS.has(request.method)) return new Response("Not found", { status: 404 });
  const slack = slackState(downSince, now);
  const ok = path === "/ready" ? slack === "connected" : slack !== "disconnected";
  return Response.json({ ok, slack }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}

export function startHealthServer(port: number, slack: SlackLink): { stop(): void } {
  const server = Bun.serve({ port, fetch: (request) => healthResponse(request, slack.downSince(), Date.now()) });
  return { stop: () => void server.stop() };
}
