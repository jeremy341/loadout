// Signed inbound webhook from the code host (GitHub's scheme). A push to main and a pull request merged into main become one channel
// notice, queued for the Slack bot as "channel-post:code-host". The signature is checked over the raw body before anything is parsed.
// The decision (which events count, the text) is in lib/platform/integrations/code-host.ts.
//
// Off: LOADOUT_CODE_HOST_NOTICES is not exactly "on", or the secret (at least 16 characters) or the channel id is missing. Then 503.
// Dedupe: the outbox row is keyed by the delivery id, so a redelivered request adds no second notice.
// A notice the queue refuses is answered 503 not_queued, so the host shows the failure and a redelivery can go through.
import { NextResponse } from "next/server";
import { channelPostKind } from "@/lib/platform/bot/channel-posts";
import { enqueueChannelPost } from "@/lib/platform/bot/outbox-data";
import { readCappedBody } from "@/lib/platform/media-limits";
import {
  CODE_HOST_DELIVERY_HEADER,
  CODE_HOST_EVENT_HEADER,
  CODE_HOST_MAX_BODY_BYTES,
  CODE_HOST_SIGNATURE_HEADER,
  codeHostDecision,
  codeHostSettings,
  type CodeHostDecision,
  deliveryIdOf,
  verifyCodeHostSignature,
} from "@/lib/platform/integrations/code-host";

export const dynamic = "force-dynamic";

const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status });

// Parses the raw body, or null when it is not JSON.
function parseJson(body: Uint8Array): unknown | null {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}

// What a verified, parsed delivery turns into. A notice is queued under its delivery id.
async function answer(decision: CodeHostDecision, channelId: string, delivery: string): Promise<NextResponse> {
  if (decision.kind === "invalid") return reply({ ok: false, error: "Body is not an event object." }, 400);
  if (decision.kind === "ping") return reply({ ok: true, state: "pong" });
  if (decision.kind === "ignored") return reply({ ok: true, ignored: true });
  const queued = await enqueueChannelPost({
    topic: "code-host",
    channelId,
    text: decision.text,
    href: null,
    dedupeKey: `${channelPostKind("code-host")}:${delivery}`,
  });
  if (!queued.ok) return reply({ ok: false, state: "not_queued", error: "The notice could not be queued for the Slack bot." }, 503);
  return reply({ ok: true, queued: true }, 202);
}

export async function POST(req: Request) {
  const settings = codeHostSettings();
  if (!settings) return reply({ ok: false, state: "not_connected", error: "Code host notices are not configured in this environment." }, 503);

  const body = await readCappedBody(req, CODE_HOST_MAX_BODY_BYTES);
  if (body === null) return reply({ ok: false, error: "Body too large." }, 413);

  const signature = req.headers.get(CODE_HOST_SIGNATURE_HEADER);
  if (!verifyCodeHostSignature({ secret: settings.secret, signature, body })) return reply({ ok: false, error: "Signature check failed." }, 401);

  const delivery = deliveryIdOf(req.headers.get(CODE_HOST_DELIVERY_HEADER));
  if (!delivery) return reply({ ok: false, error: "Missing or invalid delivery id." }, 400);

  const payload = parseJson(body);
  if (payload === null) return reply({ ok: false, error: "Body is not valid JSON." }, 400);

  return answer(codeHostDecision(req.headers.get(CODE_HOST_EVENT_HEADER), payload), settings.channelId, delivery);
}
