// Utility commands (SPEC §2.1 "Utility"). Ported from `pixorpheus/src/commands/misc.ts`.
//
// Dropped with their features: `/pixl-urban` (Urban Dictionary is a safeguarding risk for a
// 13–18 audience), `/pixl-roast` (roasting teenagers is off-persona for a mentor), `/pixl`
// avatar pixelation, `/pixl-lastship` (reads another program's ship registry), and every
// "join our channel" promo line.
//
// `/hannes-remind`, `/hannes-countdown` and `/hannes-poll` are the same commands Pixl had,
// except they are **persisted**: Pixl used `setTimeout`, so a deploy between "set it" and
// "fire it" lost the promise. `src/jobs.ts` is the queue; the reply only claims success once
// the row exists.

import { app } from "../slack/app.js";
import { runtime } from "../runtime.js";
import { BRAND, PROGRAM } from "../config.js";
import { statsSnapshot, bump, stats } from "../stats.js";
import { escapeMrkdwn, truncate } from "../slack/escape.js";
import { fetchModeLabel, getIndexMeta, indexReady } from "../docs/store.js";
import { cacheStats } from "../docs/cache.js";
import { enqueue, jobBacklog, registerHandler, type JobRow } from "../jobs.js";
import { createPoll, parsePollText, POLL_USAGE } from "../chat/polls.js";
import { cmdName, Cmd, say, usage } from "./common.js";
import { COMMANDS, helpText } from "./registry.js";
import { isHelper } from "../slack/access.js";
import { isAdmin } from "../slack/access.js";

const MAX_TIMER_MS = 24 * 60 * 60_000;

/** `10min`, `2h`, `45s`, `1d` — the grammar Pixl used, widened by `sec`/`days` spellings. */
export function parseTimer(raw: string): { ms: number; label: string; rest: string } | null {
  const m = raw.trim().match(/^(\d+)\s*(s|sec|secs|second|seconds|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)\b\s*(.*)$/i);
  if (!m) return null;
  const amount = parseInt(m[1], 10);
  const unit = m[2].toLowerCase();
  const per = unit.startsWith("s") ? 1000 : unit.startsWith("min") ? 60_000 : unit.startsWith("h") ? 3_600_000 : 86_400_000;
  const ms = amount * per;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return { ms, label: `${amount} ${unit}`, rest: m[3].trim() };
}

// Clean, about making things, and nothing that states a program figure — a "fun fact" with a
// number in it is exactly how an unpublished value escapes into a channel.
const JOKES = [
  "I told my computer I needed a break. It started playing a slideshow of my old commits.",
  "Why do hardware people never get lost? They follow the datasheet. Until revision C.",
  "There are two hard things in computing: cache invalidation, naming things, and off-by-one errors.",
  "My code works and I have no idea why. My code doesn't work and I have no idea why.",
  "I renamed a variable and the build broke. That's not fragility, that's archaeology.",
  "It's not a bug, it's an undocumented feature I wrote on purpose at 2am.",
  "A solder joint walks into a bar. Then it doesn't, because it was cold.",
  "I would tell you a UDP joke, but you might not get it.",
  "The documentation is a lie. The tests are the truth, and I have none.",
  "My project is 90% done. The other 10% is the remaining 90%.",
  "Debugging: being the detective in a crime movie where you are also the murderer.",
  "I didn't lose my work, I created a backup-free environment for learning resilience.",
];

const FACTS = [
  'The first computer "bug" was an actual moth, taped into a 1947 logbook at Harvard.',
  // Two claims below are commonly repeated and wrong as stated; the corrected versions are
  // here because a bot that repeats a nice-sounding falsehood is worse than one that is dull.
  'The USB plug is rated for roughly 1,500 insertion cycles, which is why the port fails before the device does.',
  'The @ symbol predates email by centuries — it appears in 16th-century merchant letters as shorthand for "at the rate of".',
  'Claude Shannon proved in 1937 that a circuit made of switches can express any logical statement, in a master\'s thesis twenty-one pages long.',
  'Ctrl-Alt-Del was designed by David Bradley at IBM for engineers to skip the boot sequence — the "hotkey" shortcut that Windows later borrowed for the login screen.',
  'The first webcam at Cambridge existed to watch a coffee pot, so people could see whether it was full before walking to the kitchen.',
  'An Ethernet frame carries at most 1,500 bytes of data. Everything on the internet is sliced to fit that.',
  'The 1969 ARPANET\'s first message was meant to be "LOGIN"; the system crashed after two characters, so the first word ever sent was "LO".',
  "The QWERTY layout was designed to slow typists down just enough to stop mechanical keys jamming.",
  "Git was written in two weeks because Linus Torvalds refused to use a broken version control system.",
  "The first 1GB hard drive, in 1980, weighed over 250 kg and cost about $40,000.",
  "Every image on your screen is three images: a red, a green and a blue subpixel per dot.",
  "Apollo 11's guidance computer had about 74 KB of memory in total, read-write and read-only.",
  "A single hour of a modern GPU does more floating-point maths than all of NASA's 1969 computers combined.",
  "Packet switching — breaking data into chunks that find their own route — came from a 1961 idea by Leonard Kleinrock.",
  "The USB connector is rated for about 1,500–5,000 insertions. The reason it's the weakest link in so many builds.",
  "A soldering iron at 350 °C melts tin at 232 °C. The extra heat is for the joint, not the metal.",
];

app.command(cmdName("ping"), async ({ command, ack, respond, client }) => {
  await ack();
  const meta = getIndexMeta();
  const where = runtime.helpChannel ? `<#${runtime.helpChannel}>` : `#${PROGRAM.helpChannelName}`;
  await say(
    { command, ack, respond, client },
    [
      `Pong. Uptime ${Math.round((Date.now() - stats.startedAt) / 1000)}s.`,
      `Docs index: ${indexReady() ? `${meta.pageCount} pages / ${meta.documentCount} documents` : "not loaded yet"}.`,
      `Fetch mode: ${fetchModeLabel()}.`,
      meta.fetchedAt ? `Last refresh: ${new Date(meta.fetchedAt).toISOString()}` : `Last refresh: never`,
      `AI: ${runtime.openrouterKey ? "on" : "off — no OPENROUTER_API_KEY, so answers come from the index only"}`,
      `Ask me in ${where}, or with \`${cmdName("ask")} <question>\`.`,
    ].join("\n"),
  );
});

app.command(cmdName("help"), async ({ command, ack, respond, client }) => {
  await ack();
  const c = { command, ack, respond, client };
  const helper = await isHelper(command.user_id);
  const admin = isAdmin(command.user_id);
  // Slack caps a message at 4000 characters; the catalog is close, so chunk it rather than
  // silently dropping the tail — a missing command looks like a removed command.
  const text = helpText({ helper, admin });
  const chunks = chunk(text, 3500);
  for (const [i, part] of chunks.entries()) {
    await say(c, i === 0 ? part : `*${BRAND.name} commands (continued)*\n${part}`);
  }
  void COMMANDS.length;
});

function chunk(text: string, size: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if (cur.length + line.length + 1 > size) {
      out.push(cur);
      cur = "";
    }
    cur += (cur ? "\n" : "") + line;
  }
  if (cur) out.push(cur);
  return out;
}

app.command(cmdName("stats"), async ({ command, ack, respond, client }) => {
  await ack();
  const snap = statsSnapshot();
  const cache = cacheStats();
  const c = { command, ack, respond, client };
  await say(c, [
    `*${BRAND.name} since last restart*`,
    `• AI replies: ${snap.aiReplies}`,
    `• Docs answers: ${snap.docsAnswers} (${snap.docsCacheHits} served from cache, ${fmtRate(cache.hitRate)})`,
    `• "Not in the docs": ${snap.docsNoAnswer}`,
    `• Replies dropped by the output filter: ${snap.filteredReplies}`,
    `• Model errors: ${snap.modelErrors}`,
    `• Tickets opened ${snap.ticketsOpened} / closed ${snap.ticketsClosed}`,
    `• Ships submitted ${snap.shipsSubmitted} / decided ${snap.shipDecisions}`,
    `• Reminders and timers queued: ${snap.reminders}`,
    `• Docs refreshes: ${snap.docsRefreshes} (${snap.docsStaleRefreshes} triggered early because the content changed)`,
    `Uptime: ${snap.uptime_s}s`,
  ].join("\n"));
});

function fmtRate(n: number): string {
  return `${Math.round(n * 100)}% hit rate`;
}

app.command(cmdName("coinflip"), async ({ command, ack, respond, client }) => {
  await ack();
  await say({ command, ack, respond, client }, `Coin flip: ${Math.random() < 0.5 ? "Heads" : "Tails"}`);
});

app.command(cmdName("joke"), async ({ command, ack, respond, client }) => {
  await ack();
  await say({ command, ack, respond, client }, JOKES[Math.floor(Math.random() * JOKES.length)]);
});

app.command(cmdName("fact"), async ({ command, ack, respond, client }) => {
  await ack();
  await say({ command, ack, respond, client }, FACTS[Math.floor(Math.random() * FACTS.length)]);
});

// ─── persisted timers ───────────────────────────────────────────────────────

/**
 * A reminder is a promise, so it is only made after the job row exists. If the database is
 * down the command says so instead of firing the `setTimeout` anyway and quietly losing it at
 * the next deploy.
 */
app.command(cmdName("remind"), async ({ command, ack, respond, client }) => {
  await ack();
  const c = { command, ack, respond, client };
  const parsed = parseTimer(command.text ?? "");
  if (!parsed || !parsed.rest) {
    await say(c, usage("remind", "[time] [message]", "10min stretch"));
    return;
  }
  if (parsed.ms > MAX_TIMER_MS) {
    await say(c, "The limit is 24 hours — that's a timer ceiling, not a rule about how far ahead you can plan. Set it when the date is nearer.");
    return;
  }
  const id = await enqueue(
    "reminder",
    new Date(Date.now() + parsed.ms),
    { text: truncate(parsed.rest, 800) },
    { ownerSlackId: command.user_id, channelId: command.channel_id },
  );
  if (!id) {
    await say(c, "I couldn't store that reminder — the database isn't reachable, and I don't want to promise a timer that a restart would eat. Try again shortly.");
    return;
  }
  bump("reminders");
  await say(c, `Stored. I'll ping you in ${parsed.label}: _${escapeMrkdwn(truncate(parsed.rest, 200))}_`);
});

app.command(cmdName("countdown"), async ({ command, ack, respond, client }) => {
  await ack();
  const c = { command, ack, respond, client };
  const parsed = parseTimer(command.text ?? "");
  if (!parsed || !parsed.rest) {
    await say(c, usage("countdown", "[time] [label]", "2h review window closes"));
    return;
  }
  if (parsed.ms > MAX_TIMER_MS) {
    await say(c, "Countdowns cap at 24 hours. Ask me for the date instead and I'll cite what the docs actually say about it.");
    return;
  }
  const id = await enqueue(
    "countdown",
    new Date(Date.now() + parsed.ms),
    { label: truncate(parsed.rest, 200), requester: command.user_id },
    { ownerSlackId: command.user_id, channelId: command.channel_id },
  );
  if (!id) {
    await say(c, "I couldn't store that countdown — no database connection.");
    return;
  }
  bump("reminders");
  await say(c, `⏳ Started: *${escapeMrkdwn(truncate(parsed.rest, 120))}* in ${parsed.label}. It posts in this channel when it hits zero.`);
});

app.command(cmdName("poll"), async ({ command, ack, respond, client }) => {
  await ack();
  const c = { command, ack, respond, client };
  const parsed = parsePollText(command.text ?? "");
  if (!parsed.ok) {
    await say(c, parsed.error + `\n${POLL_USAGE}`);
    return;
  }
  const res = await createPoll({ channel: command.channel_id, userId: command.user_id, poll: parsed.poll }, client);
  if (!res.ok) {
    await say(c, res.error ?? "The poll didn't get created.");
    return;
  }
  const backlog = await jobBacklog().catch(() => null);
  if (parsed.poll.durationLabel) {
    await say(c, `Poll posted${backlog ? `, closing job queued (${backlog.pending} job(s) pending).` : "."}`);
  }
});

// ─── job handlers ───────────────────────────────────────────────────────────
// A delivered DM is the whole point of a reminder, so a failed DM is retried on the next
// tick (attempts cap in `jobs.ts`) instead of being swallowed by an empty catch.

registerHandler("reminder", async (job: JobRow) => {
  const text = String(job.payload?.text ?? "");
  if (!job.owner_slack_id) throw new Error("reminder without an owner");
  await deliver(job.owner_slack_id, `⏰ Reminder you set in <#${job.channel_id ?? "a channel"}>: ${truncate(text, 700)}`, job.channel_id, "🔔");
  bump("reminders");
});

registerHandler("countdown", async (job: JobRow) => {
  const label = String(job.payload?.label ?? "your countdown");
  const requester = String(job.payload?.requester ?? job.owner_slack_id ?? "");
  if (!job.channel_id) throw new Error("countdown without a channel");
  await app.client.chat
    .postMessage({ channel: job.channel_id, text: `⏰ <@${requester}> — *${escapeMrkdwn(truncate(label, 120))}*: time's up.`, unfurl_links: false })
    .catch((e: Error) => {
      throw new Error(`countdown post failed: ${e.message}`);
    });
});

/**
 * DM, with the origin channel as the fallback: a closed DM must not turn a reminder into
 * nothing. Returns whether the DM landed, which is all the caller can honestly report.
 */
async function deliver(userId: string, text: string, fallbackChannel: string | null, emoji: string): Promise<boolean> {
  try {
    const open = await app.client.conversations.open({ users: userId });
    if (!open.channel?.id) throw new Error("no im channel");
    await app.client.chat.postMessage({ channel: open.channel.id, text, unfurl_links: false });
    return true;
  } catch (e) {
    console.warn(`[timers] dm to ${userId} failed:`, (e as Error).message);
    if (fallbackChannel) {
      await app.client.chat
        .postMessage({ channel: fallbackChannel, text: `<@${userId}> ${emoji} Timer for a message you set here: ${truncate(text, 200)}`, unfurl_links: false })
        .catch(() => {});
    }
    return false;
  }
}
