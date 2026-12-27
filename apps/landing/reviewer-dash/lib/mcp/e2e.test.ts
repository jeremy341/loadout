import { describe, expect, test } from "bun:test";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import type { AdminAccess } from "../roles";
import { testAccess } from "./testAccess";
import { registerMcpTools, type McpSources } from "./tools";

// Ported from Pixl's lib/mcp/e2e.test.ts. Drives the real SDK handler exactly as app/api/mcp/route.ts wires it, with stubbed sources,
// to prove tools/list and tools/call work over HTTP and that the role decides what a caller can even see.

const stub = (over: Partial<McpSources> = {}): McpSources =>
  new Proxy(over as McpSources, {
    get: (target, key: string) => (key in target ? target[key as keyof McpSources] : key === "now" ? Date.now : async () => []),
  });

async function rpc(who: AdminAccess, body: unknown, sources: McpSources = stub()) {
  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: "loadout-staff", version: "1.0.0" });
      registerMcpTools(server, who, { onCall: () => {}, sources });
      return server;
    },
    { legacy: "stateless", responseMode: "json" },
  );
  const res = await handler.fetch(
    new Request("https://review.example/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify(body),
    }),
  );
  const text = await res.text();
  await handler.close();
  // 2025-era clients get the stateless transport's SSE framing; 2026 ones plain JSON.
  const data = text.split("\n").find((l) => l.startsWith("data: "));
  return { status: res.status, json: JSON.parse((data ? data.slice(6) : text).trim() || "{}") };
}

describe("staff MCP over the real SDK handler", () => {
  test("tools/list shows a helper only their tools", async () => {
    const { status, json } = await rpc(testAccess("p-help", ["helper"]), { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(status).toBe(200);
    const names = (json.result.tools as { name: string }[]).map((t) => t.name);
    expect(names).toContain("tickets_open");
    expect(names).not.toContain("owner_audit_log");
    expect(names).not.toContain("review_queue_list");
  });

  test("write tools are announced as destructive", async () => {
    const { json } = await rpc(testAccess("p-owner", [], { owner: true }), { jsonrpc: "2.0", id: 1, method: "tools/list" });
    const ban = (json.result.tools as { name: string; annotations?: { destructiveHint?: boolean } }[]).find((t) => t.name === "ban_propose");
    expect(ban?.annotations?.destructiveHint).toBe(true);
  });

  test("a helper calling an owner tool is refused by the server itself", async () => {
    const { json } = await rpc(testAccess("p-help", ["helper"]), {
      jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "owner_team", arguments: {} },
    });
    expect(json.error ?? json.result?.isError).toBeTruthy();
  });

  test("an owner can call an owner tool and gets data back", async () => {
    const { json } = await rpc(
      testAccess("p-owner", [], { owner: true }),
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "owner_team", arguments: {} } },
      stub({ team: async () => [{ id: "p-team", owner: false, roles: ["reviewer"] }], handles: async () => new Map([["p-team", "Tamsin"]]) }),
    );
    expect(json.result.content[0].text).toContain("Tamsin");
  });

  test("bad arguments are rejected before any source is read", async () => {
    let ran = false;
    const { json } = await rpc(
      testAccess("p-rev", ["reviewer"]),
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "review_project_evidence", arguments: { id: "1; drop table" } } },
      stub({
        guidelinesVersion: async () => 1,
        project: async () => {
          ran = true;
          return null;
        },
      }),
    );
    expect(ran).toBe(false);
    expect(json.error ?? json.result?.isError).toBeTruthy();
  });
});
