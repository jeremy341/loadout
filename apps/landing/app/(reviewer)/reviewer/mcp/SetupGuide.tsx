"use client";

// "Connect your agent": keep the token in an environment variable, copy one prompt into any agent. The by-hand text is the
// shared one (reviewer-dash/lib/mcp/clients.ts).

import { useState } from "react";
import { TOKEN_PLACEHOLDER, mcpClientSetups } from "@/reviewer-dash/lib/mcp/clients";
import { Button, Details, Muted } from "@/reviewer-dash/app/_ui/ui";
import { TOKEN_ENV, saveTokenCommands, setupPrompt } from "./setupPrompt";
import "./mcp.css";

// A block of text with a Copy button. `name` says what it is, for the button and the block.
export function CopyBlock({ name, text }: { name: string; text: string }) {
  // The text that was copied, so the message goes away when the block changes.
  const [copied, setCopied] = useState<{ text: string; ok: boolean } | null>(null);
  const state = copied?.text === text ? copied : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text, ok: true });
    } catch {
      setCopied({ text, ok: false });
    }
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <pre className="mcp-block hc-mono" tabIndex={0} aria-label={name}>
        {text}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={copy} aria-label={`Copy ${name}`}>
          Copy
        </Button>
        <span role="status">
          {state && <Muted>{state.ok ? "Copied." : "Not copied. Select the text and copy it yourself."}</Muted>}
        </span>
      </div>
    </div>
  );
}

function ClaudeAiSteps({ endpoint }: { endpoint: string }) {
  return (
    <div className="flex flex-col gap-3">
      <ol className="mcp-steps">
        <li>Open Settings, then Connectors. Choose Add, then Add custom connector.</li>
        <li>Enter the address below.</li>
        <li>
          Choose API key, sent as Authorization: Bearer, and enter your token. If there is no API key choice, choose No sign-in and add a
          request header <code className="hc-code">authorization</code> with the value <code className="hc-code">Bearer your-token</code>.
        </li>
        <li>Add it, then ask Claude to call loadout_whoami.</li>
      </ol>
      <CopyBlock name="server address" text={endpoint} />
      <Muted>
        This is added by hand, so there is no prompt. Claude connects from Anthropic&apos;s servers: the address must be public HTTPS. On
        a Team or Enterprise plan the connector and its token are shared by the organization, and anyone using it would act as you, so do
        not add yours there. Not yet tested against this server.
      </Muted>
    </div>
  );
}

// A button that copies `text` and says so.
function CopyButton({ text, children, primary }: { text: string; children: React.ReactNode; primary?: boolean }) {
  const [state, setState] = useState<{ text: string; ok: boolean } | null>(null);
  const shown = state?.text === text ? state : null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant={primary ? "primary" : "outline"}
        size={primary ? undefined : "sm"}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState({ text, ok: true });
          } catch {
            setState({ text, ok: false });
          }
        }}
      >
        {children}
      </Button>
      <span role="status">{shown && <Muted>{shown.ok ? "Copied." : "Not copied. Open it below and copy it yourself."}</Muted>}</span>
    </div>
  );
}

const LOGOS = [
  { app: "claude", name: "Claude" },
  { app: "openai", name: "GPT (Codex)" },
  { app: "antigravity", name: "Antigravity" },
  { app: "t3", name: "T3 Code" },
];

export function SetupGuide({ endpoint, token }: { endpoint: string; token: string | null }) {
  const prompt = setupPrompt(endpoint);
  const commands = saveTokenCommands(token);

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2">
        <h3 className="hc-heading text-sm">2. Save the token on your computer</h3>
        <Muted>
          As {TOKEN_ENV}. {token ? "The copied line holds your new token." : `Swap ${TOKEN_PLACEHOLDER} for your token.`} Run it in a terminal, never an AI chat.
        </Muted>
        <div className="flex flex-wrap gap-2">
          {commands.map((c) => (
            <CopyButton key={c.system} text={c.text}>
              Copy for {c.system}
            </CopyButton>
          ))}
        </div>
        <Details summary="Show the commands">
          <div className="flex flex-col gap-2">
            {commands.map((c) => (
              <div key={c.system} className="flex flex-col gap-1">
                <Muted>
                  {c.system}. {c.how}
                </Muted>
                <CopyBlock name={`${c.system} command`} text={c.text} />
              </div>
            ))}
          </div>
        </Details>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="hc-heading text-sm">3. Paste the prompt into your agent</h3>
        <CopyButton text={prompt} primary>
          <span className="flex items-center gap-2">
            Copy setup prompt
            <span className="mcp-logos" aria-hidden="true">
              {LOGOS.map((l) => (
                <span key={l.app} className="mcp-logo" data-app={l.app} title={l.name}>
                  {l.app === "t3" ? "T3" : ""}
                </span>
              ))}
            </span>
          </span>
        </CopyButton>
        <Muted>For Claude, GPT (Codex), Antigravity, T3 Code and others. Your token is not in it.</Muted>
        <Details summary="Show the prompt">
          <CopyBlock name="setup prompt" text={prompt} />
        </Details>
        <Details summary="Set it up by hand">
          <div className="flex flex-col gap-4">
            {token && <Muted>These contain your new token, so do not paste them into an AI chat.</Muted>}
            {mcpClientSetups(endpoint, token).map((c) => (
              <div key={c.key} className="flex flex-col gap-1">
                <strong className="text-sm">{c.label}</strong>
                <Muted>{c.how}</Muted>
                <CopyBlock name={`${c.label} setup`} text={c.text} />
                {c.note && <Muted>{c.note}</Muted>}
              </div>
            ))}
            <div className="flex flex-col gap-1">
              <strong className="text-sm">Claude Desktop or claude.ai</strong>
              <ClaudeAiSteps endpoint={endpoint} />
            </div>
          </div>
        </Details>
      </section>
    </div>
  );
}
