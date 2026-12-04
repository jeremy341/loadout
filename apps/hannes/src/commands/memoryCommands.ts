import type { Cmd } from "./common.js";
import { app } from "../slack/app.js";
import { cmdName, mentionedUser, requireAdmin, requireHelper, safe, say } from "./common.js";
import { BRAND, PROGRAM } from "../config.js";
import { audit } from "../audit.js";
import { isAdmin } from "../slack/access.js";
import { addProgramFact, listProgramFacts, loadProgramMemory, programFacts, removeProgramFact } from "../memory/program.js";
import { getFactsForDisplay, getSafeTraits, loadMemory, userMemory } from "../memory/users.js";
import { getStyleNotes } from "../memory/style.js";
import { dbEnabled } from "../db/client.js";

// Memory commands (SPEC §4.7, §8): `/hannes-mymemory`, `/hannes-remember`, `/hannes-forget`,
// `/hannes-memories`.
//
// Four rules, all of them here rather than inside the memory modules, because a memory module
// that gates itself is a memory module someone forgets to gate:
//
//  1. **Your own memory is readable by you, and only you.** `/hannes-mymemory @someone-else` is
//     admin-only and audited when it succeeds. The facts are free text an LLM wrote about a
//     person; letting a third party read them is exactly what §8 exists to prevent.
//  2. **Server facts are admin-only, and helper-Readable.** `/hannes-memories` is helper-gated
//     because a helper has to be able to check whether a stale program fact is what made the bot
//     say something wrong — that is an operational need, and the content is about the program,
//     not about a person.
//  3. **Nothing is stored when the store is unavailable.** `addProgramFact` returns `ok: false`
//     when the write fails; the command must then *not* say "recorded". A bot that confirms a
//     write it did not perform teaches its admins to distrust the confirmation.
//  4. **The display is escaped.** A stored fact could contain Slack markup or a channel mention,
//     so every fact goes through `safe()` before it is printed.

export function registerMemoryCommands(): void {
  app.command(cmdName("mymemory"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    const target = mentionedUser(command.text ?? "");
    const askingAboutSomeoneElse = Boolean(target && target !== command.user_id);

    if (askingAboutSomeoneElse) {
      // Fail closed: this path reveals another person's stored facts, so a non-admin gets the
      // standard refusal and the *attempt* is audited.
      if (!(await requireAdmin(c, "memory.read_other"))) return;
      void audit({ action: "memory.read_other", slackId: command.user_id, target, result: "ok" }, true);
    }

    const userId = askingAboutSomeoneElse ? target! : command.user_id;
    const facts = getFactsForDisplay(userId);
    const traits = getSafeTraits(userId);
    const heading = askingAboutSomeoneElse ? `*Memory for <@${userId}>* (admin view)` : `*What ${BRAND.name} remembers about you*`;

    if (!facts.length && !traits.length) {
      await say(
        c,
        askingAboutSomeoneElse
          ? `_Nothing stored about <@${userId}>, beyond what the identity filter removes._`
          : `_I haven't stored anything about you. ${BRAND.name} only keeps what it learns from messages you chose to have a conversation in — never from a channel you were merely present in, and never a name, pronoun, age, location or contact detail._`,
      );
      return;
    }
    const foot = askingAboutSomeoneElse
      ? `_Stored facts are the bot's own notes, not a record of what you said. An admin can remove them._`
      : `_These are notes ${BRAND.name} inferred from this workspace's conversations — not verified, and not what the program holds about you. If one is wrong, say so in the help channel and a helper can clear it._`;
    await say(
      c,
      safe(
        [
          heading,
          facts.length ? `Facts:\n${facts.map((f) => `• ${f}`).join("\n")}` : "",
          traits.length ? `Style notes:\n${traits.map((t) => `• ${t}`).join("\n")}` : "",
          foot,
        ]
          .filter(Boolean)
          .join("\n\n"),
        3400,
      ),
    );
  });

  app.command(cmdName("remember"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireAdmin(c, "memory.add"))) return;
    const text = (command.text ?? "").trim();
    if (!text) {
      await say(c, `_What should I remember? \`/hannes-remember <one sentence>\`. These notes are injected into every reply as context, so they should be about ${PROGRAM.name}, not about a person._`);
      return;
    }
    if (!dbEnabled()) {
      await say(c, `_The database is off, so a fact here would be lost on the next restart. I won't tell you I remembered something I can't keep._`);
      return;
    }
    await loadProgramMemory();
    const res = await addProgramFact(text, command.user_id);
    void audit({ action: "memory.add", slackId: command.user_id, result: res.ok ? "ok" : "error" }, true);
    await say(c, res.ok ? `${res.message} It goes into every reply as context, and the live docs still win over it.` : `_Not stored: ${res.message}_`);
  });

  app.command(cmdName("forget"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireAdmin(c, "memory.remove"))) return;
    const raw = (command.text ?? "").trim();
    const index = Number(raw.replace(/^#/, ""));
    if (!raw || !Number.isInteger(index) || index < 1) {
      await say(c, `_Which one? \`/hannes-forget 3\` — see the numbering with \`/hannes-memories\`._`);
      return;
    }
    await loadProgramMemory();
    const res = await removeProgramFact(index);
    void audit({ action: "memory.remove", slackId: command.user_id, target: String(index), result: res.ok ? "ok" : "error" }, true);
    await say(c, res.ok ? `${res.message} ${programFacts().length} left.` : `_Not removed: ${res.message}_`);
  });

  app.command(cmdName("memories"), async ({ command, respond, client, ack }) => {
    await ack();
    const c: Cmd = { command, respond, client };
    if (!(await requireHelper(c, "memory.list"))) return;
    await Promise.all([loadProgramMemory(), loadMemory()]);
    const facts = listProgramFacts();
    const notes = getStyleNotes();
    const tracked = userMemory.size;
    await say(
      c,
      safe(
        [
          `*${PROGRAM.name} server facts* (${facts.length})`,
          facts.length ? facts.map((f) => `• ${f.replace(/^\d+\. /, "")}`).join("\n") : `_None. Add one with \`/hannes-remember <fact>\`._`,
          ``,
          `*Style notes* — ${notes ? `${notes.length} characters` : "none"}`,
          notes ? `> ${notes.split("\n").slice(0, 8).join("\n> ")}${notes.split("\n").length > 8 ? "\n> …" : ""}` : `_No collected style notes. Training is off unless an admin runs \`${BRAND.inlinePrefix}train\` in the training channel._`,
          ``,
          `_Per-person memory covers ${tracked} ${tracked === 1 ? "person" : "people"} and isn't listed here — \`/hannes-mymemory\` shows a person their own. Personal data is filtered out at write and at read._`,
        ].join("\n"),
        3400,
      ),
    );
  });
}
