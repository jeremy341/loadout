import { describe, expect, test } from "bun:test";
import { TOKEN_PLACEHOLDER } from "@/reviewer-dash/lib/mcp/clients";
import { generateToken } from "@/reviewer-dash/lib/mcp/tokens";
import { TOKEN_ENV, saveTokenCommands, setupPrompt } from "./setupPrompt";

const ENDPOINT = "https://review.example/api/mcp";

describe("MCP setup prompt", () => {
  test("one prompt gives the address, the header, the variable and a check call, and no token", () => {
    const prompt = setupPrompt(ENDPOINT);
    for (const part of [ENDPOINT, "Authorization", TOKEN_ENV, "This message does not contain it.", "loadout_whoami", "request_secret"]) expect(prompt).toContain(part);
    // The endpoint refuses a token in the address (auth.ts).
    expect(prompt).not.toContain(`${ENDPOINT}?`);
    expect(prompt).not.toContain(TOKEN_PLACEHOLDER);
  });

  test("the Claude Code command keeps the variable unexpanded", () => {
    expect(setupPrompt(ENDPOINT)).toContain(`--header 'Authorization: Bearer \${${TOKEN_ENV}}'`);
  });

  test("only the save commands hold the token", () => {
    const token = generateToken();
    for (const c of saveTokenCommands(token)) expect(c.text).toContain(token);
    for (const c of saveTokenCommands(null)) expect(c.text).toContain(TOKEN_PLACEHOLDER);
  });
});
