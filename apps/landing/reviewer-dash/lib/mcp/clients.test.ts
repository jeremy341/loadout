import { describe, expect, test } from "bun:test";
import { mcpClientSetups, TOKEN_PLACEHOLDER } from "./clients";
import { bearerFrom, generateToken, looksLikeToken } from "./tokens";

const ENDPOINT = "https://review.example/api/mcp";
const textOf = (key: string, token: string | null) => mcpClientSetups(ENDPOINT, token).find((c) => c.key === key)!.text;

describe("MCP client setup text", () => {
  test("every client gets the address and the token as a bearer header", () => {
    const token = generateToken();
    for (const client of mcpClientSetups(ENDPOINT, token)) {
      expect(client.text).toContain(ENDPOINT);
      expect(client.text).toContain(`Bearer ${token}`);
      expect(client.text).not.toContain(TOKEN_PLACEHOLDER);
      // The endpoint refuses a token in the address (auth.ts).
      expect(client.text).not.toContain(`${ENDPOINT}?`);
    }
  });

  test("without a fresh token the text holds a placeholder that is not a valid token", () => {
    expect(looksLikeToken(TOKEN_PLACEHOLDER)).toBe(false);
    for (const client of mcpClientSetups(ENDPOINT, null)) expect(client.text).toContain(`Bearer ${TOKEN_PLACEHOLDER}`);
  });

  test("client keys are unique", () => {
    const keys = mcpClientSetups(ENDPOINT, null).map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("the Codex text is valid TOML with the header Codex sends", () => {
    const token = generateToken();
    const config = Bun.TOML.parse(textOf("codex", token)) as {
      mcp_servers: { loadout: { url: string; http_headers: { Authorization: string } } };
    };
    expect(config.mcp_servers.loadout.url).toBe(ENDPOINT);
    expect(bearerFrom(config.mcp_servers.loadout.http_headers.Authorization)).toBe(token);
  });

  test("the Cursor text is valid JSON with the header Cursor sends", () => {
    const token = generateToken();
    const config = JSON.parse(textOf("cursor", token));
    expect(config.mcpServers.loadout.url).toBe(ENDPOINT);
    expect(bearerFrom(config.mcpServers.loadout.headers.Authorization)).toBe(token);
  });
});
