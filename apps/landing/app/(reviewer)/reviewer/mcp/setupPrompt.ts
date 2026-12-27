// The setup prompt a person can hand to their AI agent, per app. Pure, so the exact text is unit-tested.
// The token is never part of a prompt: a prompt goes to a model provider. It names an environment variable, or tells the agent to
// ask for the token privately.

import { SERVER_NAME, TOKEN_PLACEHOLDER } from "@/reviewer-dash/lib/mcp/clients";

export const TOKEN_ENV = "LOADOUT_MCP_TOKEN";

// The commands that keep the token in the environment variable the prompts name. These do hold the token.
export function saveTokenCommands(token: string | null): { system: string; how: string; text: string }[] {
  const value = token ?? TOKEN_PLACEHOLDER;
  return [
    { system: "macOS or Linux", how: "Add this line to ~/.zshrc or ~/.bashrc.", text: `export ${TOKEN_ENV}="${value}"` },
    { system: "Windows", how: "Run this once in a terminal.", text: `setx ${TOKEN_ENV} "${value}"` },
  ];
}

function intro(endpoint: string): string {
  return `Connect yourself to the LOADOUT staff MCP server, so you can use its tools.

Server name: ${SERVER_NAME}
Transport: Streamable HTTP
Address: ${endpoint}
Sign-in: the request header "Authorization: Bearer <my token>"`;
}

const RULES = `Never print, log or commit the token, and never put it in an address.
If a server called ${SERVER_NAME} is already set up, tell me where it points and ask before you replace it.`;

const CHECK = `When the ${SERVER_NAME} tools are available, call loadout_whoami and tell me what my role allows.`;

// One prompt for every agent: the server is the same for all of them, only where each keeps its settings differs.
export function setupPrompt(endpoint: string): string {
  return [
    intro(endpoint),
    `My token is a secret. This message does not contain it. It is in the environment variable ${TOKEN_ENV} on this computer.
If you have a private way to ask me for a secret (T3 Code: request_secret), use that instead. Otherwise check that the variable is set, without printing its value, and stop and tell me if it is not. Do not ask me to paste the token into this chat.`,
    `Then add the server to your own MCP settings, the way your app supports it, saving a reference to the variable and not the token.
Claude Code: claude mcp add --transport http --scope user ${SERVER_NAME} ${endpoint} --header 'Authorization: Bearer \${${TOKEN_ENV}}'
Codex: under [mcp_servers.${SERVER_NAME}] in ~/.codex/config.toml set url = "${endpoint}" and bearer_token_env_var = "${TOKEN_ENV}".
T3 Code: t3_mcp_server_update, with the token saved as a secret in the Authorization header, after "Bearer ".
Antigravity, Cursor and others: your MCP settings file, with your app's way of reading an environment variable in a header.
If your app cannot do that, can only sign in with OAuth, or does not let you change its settings, stop and tell me.`,
    RULES,
    `Tell me if I need to restart you. ${CHECK}`,
  ].join("\n\n");
}
