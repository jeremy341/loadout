// Setup text for the MCP clients the MCP page names. LOADOUT addition: Pixl's page shows the Claude Code command only. The endpoint takes
// any client that speaks Streamable HTTP and sends a bearer header (./auth.ts), so this is wording, not a list of what is let in.
// Pure (no DB, no Next), so the exact text is unit-tested.

export const SERVER_NAME = "loadout";
// Stands in for the token until one has just been made: the real one is shown once and never stored.
export const TOKEN_PLACEHOLDER = "ldm_your_token";

export interface McpClientSetup {
  key: string;
  label: string;
  // Where the text goes, in one sentence.
  how: string;
  text: string;
  note?: string;
}

export function mcpClientSetups(endpoint: string, token: string | null): McpClientSetup[] {
  const bearer = `Bearer ${token ?? TOKEN_PLACEHOLDER}`;
  return [
    {
      key: "claude-code",
      label: "Claude Code",
      how: "Run this in a terminal.",
      text: `claude mcp add --transport http ${SERVER_NAME} ${endpoint} --header "Authorization: ${bearer}"`,
    },
    {
      key: "codex",
      label: "Codex",
      how: "Add this to ~/.codex/config.toml, then restart Codex.",
      text: `[mcp_servers.${SERVER_NAME}]\nurl = "${endpoint}"\nhttp_headers = { Authorization = "${bearer}" }`,
      note: "The Codex app, the command line and the editor extension all read this file.",
    },
    {
      key: "t3-code",
      label: "T3 Code",
      how: "Open Settings, then Tools, and add an HTTP server with these values. Mark the header as secret.",
      text: `Name: ${SERVER_NAME}\nURL: ${endpoint}\nHeader: Authorization\nValue: ${bearer}`,
      note: "T3 Code passes it to the agents it runs, such as Claude, Codex and OpenCode.",
    },
    {
      key: "opencode",
      label: "OpenCode",
      how: "Run this in a terminal.",
      text: `opencode mcp add ${SERVER_NAME} --url ${endpoint} --header "Authorization=${bearer}"`,
    },
    {
      key: "gemini-cli",
      label: "Gemini CLI",
      how: "Run this in a terminal.",
      text: `gemini mcp add --scope user --transport http --header "Authorization: ${bearer}" ${SERVER_NAME} ${endpoint}`,
    },
    {
      key: "cursor",
      label: "Cursor",
      how: "Add this to ~/.cursor/mcp.json.",
      text: JSON.stringify({ mcpServers: { [SERVER_NAME]: { url: endpoint, headers: { Authorization: bearer } } } }, null, 2),
    },
    {
      key: "other",
      label: "Other apps",
      how: "Any app that supports remote MCP servers over HTTP with a custom header works. Give it these values.",
      text: `URL: ${endpoint}\nTransport: Streamable HTTP\nHeader: Authorization: ${bearer}`,
      note: "Apps that can only sign in with OAuth, and apps that run inside a web page, cannot connect.",
    },
  ];
}
