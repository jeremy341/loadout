import type { Cmd } from "./common.js";
import { app } from "../slack/app.js";
import { cmdName, say } from "./common.js";
import { renderCalc } from "./shared.js";
import { indexReady, refreshIndex } from "../docs/store.js";
import { calcLevel, calcOre, calcPrice, calcPrize, calcXp, type CalcResult } from "../loadout/calculators.js";
import { bump } from "../stats.js";

// The five calculators (SPEC §6.2, §6.3).
//
// All the arithmetic lives in `src/loadout/calculators.ts` as pure functions over the fact
// table, and that module is what the tests exercise. This file is deliberately thin: it exists
// so a Slack command can never do something the pure function wouldn't do on its own — no
// defaulting a missing rate to zero, no collapsing a band to a single figure, no answering from
// memory when the index is down.
//
// Two rules from §6.1 belong here rather than in the calculator because they are about the
// *command*, not the maths:
//   • the index is checked and refreshed, never assumed. An empty index would otherwise make
//     every calculator say "not published" for a reason that has nothing to do with the docs;
//   • the reply is ephemeral (the default in `say`). A price or an XP figure posted in-channel
//     reads like a quote the program gave, and it is not one.

async function run(c: Cmd, get: () => Promise<CalcResult>): Promise<void> {
  if (!indexReady()) {
    // One attempt to build it, because "the index is empty" and "the docs are not readable"
    // are different sentences and only the second one is worth telling the user.
    await refreshIndex(false).catch(() => null);
    if (!indexReady()) {
      await say(c, "_The docs index isn't available right now, so I can't work a number out. I won't answer these from memory — try `/hannes-docs refresh` once the site is reachable._");
      return;
    }
  }
  const res = await get();
  bump("calculations");
  await say(c, renderCalc(res));
}

export function registerCalcCommands(): void {
  app.command(cmdName("ore"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    const text = command.text ?? "";
    if (!text.trim()) {
      await say(c, `_Hours to Ore. Try:_ \`/hannes-ore 32\` — and a track only matters for XP, not ore._\n\n_Example:_ \`/hannes-ore 120\``);
      return;
    }
    await run(c, () => calcOre(text));
  });

  app.command(cmdName("xp"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    const text = command.text ?? "";
    if (!text.trim()) {
      await say(c, "_Track XP needs a track, because the tracks differ. Try:_ `/hannes-xp 30 software`");
      return;
    }
    await run(c, () => calcXp(text));
  });

  app.command(cmdName("level"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    await run(c, () => calcLevel(command.text));
  });

  app.command(cmdName("price"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    // No arguments is the moment to show the shape of the command: the requisition and the
    // second-level terms are not guessable from the name.
    if (!(command.text ?? "").trim()) {
      await say(c, "_Nothing to price. Try:_\n`/hannes-price Raspberry Pi 5 16 field`\n`/hannes-price 1000 16 or 12 general`");
      return;
    }
    await run(c, () => calcPrice(command.text ?? ""));
  });

  app.command(cmdName("prize"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    await run(c, () => calcPrize(command.text));
  });
}
