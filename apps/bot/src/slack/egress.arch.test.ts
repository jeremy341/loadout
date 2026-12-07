import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createSlashReply, escapeText } from "./egress";

// Every message to Slack goes through SlackWeb (slack/app.ts), whose text parameters accept only SafeText.
// This test keeps the rest of the code from calling the Slack send methods directly and so skipping that rule.
const SRC = join(import.meta.dir, "..");
// Picture uploads and deletes are sends too, so they are held to the same rule.
const SEND = /\.chat\.(postMessage|postEphemeral|update|scheduleMessage)\b|\bchat\.(postMessage|postEphemeral|update)\(|\.files\.(uploadV2|upload|delete)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

describe("egress architecture", () => {
  test("only slack/app.ts calls the Slack send methods", () => {
    const offenders = sourceFiles(SRC)
      .filter((file) => !file.endsWith(join("slack", "app.ts")))
      .filter((file) => SEND.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  // A slash command's respond() is a second way out to Slack. It may only be called inside createSlashReply, whose message
  // text is SafeText, so a command cannot answer with a plain string.
  test("only createSlashReply (slack/egress.ts) calls respond(", () => {
    const RESPOND = /(?<![.\w])respond\s*\(/;
    const offenders = sourceFiles(SRC)
      .filter((file) => !file.endsWith(join("slack", "egress.ts")))
      .filter((file) => RESPOND.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  test("a slash reply takes SafeText, so a plain string does not compile", async () => {
    const sent: unknown[] = [];
    const reply = createSlashReply({ respond: async (message) => sent.push(message), log: { debug() {}, info() {}, warn() {}, error() {} }, name: "t" });
    const compileCheckOnly = (): void => {
      // @ts-expect-error a plain string is not SafeText
      void reply({ text: "plain <!channel>" });
    };
    expect(typeof compileCheckOnly).toBe("function");
    await reply({ text: escapeText("fine <x>") });
    expect(sent).toEqual([{ text: "fine &lt;x&gt;", response_type: "ephemeral" }]);
  });
});
