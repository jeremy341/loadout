import type { Cmd } from "./common.js";
import { app } from "../slack/app.js";
import { cmdName, say } from "./common.js";
import { renderAdvisor } from "./shared.js";
import { indexReady, refreshIndex } from "../docs/store.js";
import { ADVISOR_MIN_CHARS, adviseFit, adviseResearch, adviseTrack, type AdvisorResult } from "../loadout/advisor.js";
import { bump } from "../stats.js";

// The project-fit advisor (SPEC §6.4): `/hannes-fit`, `/hannes-track`, `/hannes-research`.
//
// The gating that matters is in `src/loadout/advisor.ts` — this file only refuses the empty
// case before reaching it. Two reasons the refusal is here as well:
//
//   • A one-word idea produces a *confident* paragraph of advice about a project nobody
//     described. The advisor's own minimum-length rule exists for that, and calling it with an
//     empty string would just return its "tell me more" text — cheaper and clearer to say it
//     before doing the retrieval.
//   • The commands are the only place that knows the index state. The advisor degrades to
//     `status: "unavailable"`; that message belongs here, next to the identical one the
//     calculators use, not three layers down.

async function run(c: Cmd, get: () => Promise<AdvisorResult>): Promise<void> {
  if (!indexReady()) {
    await refreshIndex(false).catch(() => null);
    if (!indexReady()) {
      await say(c, "_I can't read the docs right now, so I won't advise on a track from memory. A track choice decides where your XP goes, and getting it wrong costs the builder a resubmission. Try again shortly or ask a helper in the help channel._");
      return;
    }
  }
  const res = await get();
  bump("adviceGiven");
  await say(c, renderAdvisor(res));
}

const TOO_SHORT = (min: number) =>
  `_I need a description, not a name — at least about ${min} characters, ideally what it does and who it's for. Try:_\n\`/hannes-fit A keycap splitter I can run on my laptop; it parses a keyboard layout file and writes out per-keycap SVGs for a laser cutter, and I'd build the layout editor in the browser.\``;

export function registerAdvisorCommands(): void {
  app.command(cmdName("fit"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    const idea = (command.text ?? "").trim();
    if (idea.length < ADVISOR_MIN_CHARS) {
      await say(c, idea ? TOO_SHORT(ADVISOR_MIN_CHARS) : `_What are you thinking of building? Paste a sentence or two about it: \`/hannes-fit <description>\`. I'll read the docs and tell you which track it sits in and what the submission has to contain._`);
      return;
    }
    await run(c, () => adviseFit(idea));
  });

  app.command(cmdName("track"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    const description = (command.text ?? "").trim();
    if (description.length < ADVISOR_MIN_CHARS) {
      await say(c, `_Same rule as \`/hannes-fit\`: a track read needs a description of about ${ADVISOR_MIN_CHARS} characters. A project has exactly one track, so this is worth getting right._`);
      return;
    }
    await run(c, () => adviseTrack(description));
  });

  app.command(cmdName("research"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    const question = (command.text ?? "").trim();
    if (!question) {
      await say(c, `_What are you investigating? \`/hannes-research <question>\` — Research Mode is for work whose value is the finding, not only the artifact, and the submission has to show the process._`);
      return;
    }
    await run(c, () => adviseResearch(question));
  });
}
