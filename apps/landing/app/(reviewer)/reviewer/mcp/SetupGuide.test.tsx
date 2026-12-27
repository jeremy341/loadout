import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { generateToken } from "@/reviewer-dash/lib/mcp/tokens";
import { SetupGuide } from "./SetupGuide";

const ENDPOINT = "https://review.example/api/mcp";

// The text of the block with this accessible name.
const block = (html: string, name: string) => html.split(`aria-label="${name}">`)[1]?.split("</pre>")[0];

describe("the setup guide", () => {
  test("a fresh token is in the save command and the by-hand text, never in the prompt", () => {
    const token = generateToken();
    const html = renderToStaticMarkup(<SetupGuide endpoint={ENDPOINT} token={token} />);
    expect(block(html, "setup prompt")).toContain(ENDPOINT);
    expect(block(html, "setup prompt")).not.toContain(token);
    expect(block(html, "macOS or Linux command")).toContain(token);
    expect(block(html, "Claude Code setup")).toContain(token);
  });

  test("one copy button, no app picker, and the claude.ai steps are still there", () => {
    const html = renderToStaticMarkup(<SetupGuide endpoint={ENDPOINT} token={null} />);
    expect(html).toContain("Copy setup prompt");
    expect(html).not.toContain("<select");
    expect(html).toContain("Add custom connector");
  });
});
