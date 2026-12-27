// Alerts for the team's own Slack channels, queued as channel posts for the bot. Server only. Each is off unless its switch is exactly
// "on" and its channel id is set. Nothing here ever throws: an alert that could not be queued never fails a submit or a report.
//
// API:
//   alertConfig(switch, channel, env?) -> { channelId } | null
//   alertShipSubmitted(projectId, move, now, env?)   title, track, builder and the desk link; one per project, round and day, so taking a
//                                                    ship back and sending it again does not post twice
//   alertReportFiled({ id, number, reason }, env?)   the category and the desk link only: no report text, target or reporter
import { builderLabel } from "./builder-label";
import { channelPostKind, postSafeText, type ChannelPostTopic } from "./bot/channel-posts";
import { reviewDeskBase } from "./bot/outbox";
import { enqueueChannelPost } from "./bot/outbox-data";
import { db } from "./db";

type Env = Record<string, string | undefined>;

const CHANNEL = /^[CG][A-Z0-9]{8,20}$/;
// Categories where a person may be at risk, so they are marked in the alert.
export const URGENT_REASONS: readonly string[] = ["Safety", "Privacy"];

export function alertConfig(switchName: string, channelName: string, env: Env = process.env): { channelId: string } | null {
  if (env[switchName] !== "on") return null;
  const channelId = (env[channelName] ?? "").trim();
  return CHANNEL.test(channelId) ? { channelId } : null;
}

async function post(topic: ChannelPostTopic, channelId: string, text: string, path: string, key: string, env: Env): Promise<void> {
  const base = reviewDeskBase(env);
  const queued = await enqueueChannelPost({ topic, channelId, text, href: base ? `${base}${path}` : null, dedupeKey: `${channelPostKind(topic)}:${key}` });
  if (!queued.ok) console.warn("alert.not_queued", topic);
}

export async function alertShipSubmitted(projectId: string, move: string, now: Date, env: Env = process.env): Promise<void> {
  const config = alertConfig("LOADOUT_SHIP_ALERTS", "LOADOUT_SHIP_ALERT_CHANNEL_ID", env);
  if (!config) return;
  try {
    const project = await db().project.findUnique({
      where: { id: projectId },
      select: { seq: true, title: true, track: true, isUpdate: true, resubmitCount: true, owner: { select: { id: true, handle: true } } },
    });
    if (!project) return;
    const lead = move === "resubmit" ? "Shipped again" : project.isUpdate ? "Update shipped" : "New ship";
    const text = `${lead}: ${postSafeText(project.title, 120)}\nTrack: ${postSafeText(project.track ?? "none", 40)}. Builder: ${postSafeText(builderLabel(project.owner.handle, project.owner.id), 60)}.`;
    const key = `${projectId}:${project.resubmitCount}:${now.toISOString().slice(0, 10)}`;
    await post("ship-alert", config.channelId, text, `/review/${project.seq}`, key, env);
  } catch {
    console.warn("alert.failed", "ship-alert");
  }
}

export async function alertReportFiled(report: { id: string; number: number; reason: string }, env: Env = process.env): Promise<void> {
  const config = alertConfig("LOADOUT_REPORT_ALERTS", "LOADOUT_REPORT_ALERT_CHANNEL_ID", env);
  if (!config) return;
  try {
    const lead = URGENT_REASONS.includes(report.reason) ? ":rotating_light: URGENT report" : "New report";
    await post("report-alert", config.channelId, `${lead}. Category: ${report.reason}.`, `/reports/${report.number}`, report.id, env);
  } catch {
    console.warn("alert.failed", "report-alert");
  }
}
