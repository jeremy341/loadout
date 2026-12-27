import { describe, expect, test } from "bun:test";
import { join, sep } from "path";
import { parse } from "yaml";
import { routePathFromFile } from "../public-routes";
import { escapeHtml, renderDocsHtml } from "./docs-html";
import { API_LIMITS, OPENAPI_DOCUMENT, OPENAPI_YAML } from "./openapi";
import { BUILDER_SEARCH_MAX, PROJECT_SEARCH_MAX } from "./query";

const V1_DIR = join(import.meta.dir, "..", "..", "..", "app", "api", "v1");

async function v1RouteFiles(): Promise<string[]> {
  const found: string[] = [];
  for await (const file of new Bun.Glob("**/route.ts").scan({ cwd: V1_DIR })) found.push(file.split(sep).join("/"));
  return found.sort();
}

// "/api/v1/projects/:id" -> "/api/v1/projects/{id}", the OpenAPI spelling.
const toOpenApiPath = (path: string) => path.replace(/:(\w+)/g, "{$1}");

type Operation = {
  security?: unknown[];
  responses?: Record<string, unknown>;
  parameters?: { name: string; schema?: Record<string, unknown> }[];
  "x-required-scope"?: string;
};

function operations(): { path: string; method: string; op: Operation }[] {
  const out: { path: string; method: string; op: Operation }[] = [];
  for (const [path, item] of Object.entries(OPENAPI_DOCUMENT.paths)) {
    for (const [method, op] of Object.entries(item as Record<string, Operation>)) out.push({ path, method, op });
  }
  return out;
}

function successSchema(path: string): Record<string, unknown> | undefined {
  const op = operations().find((item) => item.path === path)?.op;
  const response = op?.responses?.["200"] as { content?: Record<string, { schema?: Record<string, unknown> }> } | undefined;
  const raw = response?.content?.["application/json"]?.schema;
  if (!raw || typeof raw.$ref !== "string") return raw;
  const name = raw.$ref.split("/").at(-1) ?? "";
  return (OPENAPI_DOCUMENT.components.schemas as Record<string, Record<string, unknown>>)[name];
}

describe("OpenAPI document", () => {
  test("is OpenAPI 3.1 and the YAML is the same document", () => {
    expect(OPENAPI_DOCUMENT.openapi).toBe("3.1.0");
    expect(parse(OPENAPI_YAML)).toEqual(JSON.parse(JSON.stringify(OPENAPI_DOCUMENT)));
  });

  test("lists every route file under app/api/v1, and nothing that is not a route", async () => {
    const fromFiles = (await v1RouteFiles()).map((file) => toOpenApiPath(routePathFromFile(`v1/${file}`))).sort();
    const documented = Object.keys(OPENAPI_DOCUMENT.paths).sort();
    expect(documented).toEqual(fromFiles);
  });

  test("every operation names its security and documents a 429", () => {
    const all = operations();
    expect(all.length).toBeGreaterThan(0);
    for (const { path, op } of all) {
      expect(Array.isArray(op.security)).toBe(true);
      expect(op.security?.length).toBeGreaterThan(0);
      expect(Object.keys(op.responses ?? {})).toContain("429");
      expect(Object.keys(op.responses ?? {})).toContain("401");
      expect(Object.keys(op.responses ?? {})).toContain("403");
      expect(path.startsWith("/api/v1/")).toBe(true);
    }
  });

  test("documents the success media type and internal error each route can return", () => {
    for (const { path, op } of operations()) {
      const responses = op.responses ?? {};
      expect(Object.keys(responses)).toContain("500");
      const success = responses["200"] as { content?: Record<string, unknown> } | undefined;
      const expectedType = path === "/api/v1/docs" ? "text/html" : path === "/api/v1/openapi.yaml" ? "text/yaml" : "application/json";
      expect(Object.keys(success?.content ?? {})).toEqual([expectedType]);
    }
  });

  test("documents the not found responses for lookups that can miss", () => {
    const documented = new Set(operations().filter(({ op }) => Object.hasOwn(op.responses ?? {}, "404")).map(({ path }) => path));
    expect(documented).toEqual(new Set([
      "/api/v1/me",
      "/api/v1/me/export",
      "/api/v1/projects/{id}",
      "/api/v1/projects/{id}/journal",
      "/api/v1/builders/{handle}",
    ]));
  });

  test("documents every response field returned by each route", () => {
    const fields: Record<string, string[]> = {
      "/api/v1/me": ["id", "handle", "displayName", "bio", "joinedAt", "statsVisible"],
      "/api/v1/me/projects": ["items", "nextCursor"],
      "/api/v1/me/hours": ["source", "from", "to", "bucket", "totalSeconds", "series", "byProject", "byTrack", "lastSyncAt", "lastStatus"],
      "/api/v1/me/tracks": ["tracks"],
      "/api/v1/me/ledger": ["balance", "items", "nextCursor"],
      "/api/v1/me/activity": ["from", "to", "timezone", "days"],
      "/api/v1/me/export": ["airtableSubmissions",
        "profile", "projects", "journal", "hackatime", "hours", "ledger", "orders", "customOrders", "notifications",
        "notificationPreferences", "following", "followers", "blocks", "bookmarks", "kudos", "apiKeys", "mcpTokens", "reportsFiled", "collaborations",
        "collaboratorInvitations", "ideas", "referrals", "referralsReceived", "formSubmissions", "pollVotes", "eventRsvps",
        "projectComments", "ideaVotes", "ideaApplications", "guidelinesAcknowledged", "requisitionUses", "hackatimeProjects",
        "shopSaves", "toolbeltBlocks", "supportTickets", "slackBot", "format", "version", "exportedAt",
      ],
      "/api/v1/projects": ["items", "nextCursor"],
      "/api/v1/projects/{id}": ["id", "title", "description", "track", "status", "ownerHandle", "approvedHours", "repoUrl", "demoUrl", "createdAt"],
      "/api/v1/projects/{id}/journal": ["items", "nextCursor"],
      "/api/v1/builders": ["items", "nextCursor"],
      "/api/v1/builders/{handle}": ["handle", "bio", "joinedAt", "projectCount"],
      "/api/v1/stats/overview": ["day", "kind", "data"],
      "/api/v1/stats/tracks": ["day", "kind", "data"],
      "/api/v1/stats/daily": ["kind", "from", "to", "days"],
      "/api/v1/leaderboards/hours": ["window", "asOf", "items"],
    };

    for (const [path, expected] of Object.entries(fields)) {
      const schema = successSchema(path);
      expect(Object.keys((schema?.properties ?? {}) as Record<string, unknown>).sort(), path).toEqual([...expected].sort());
    }
  });

  test("documents the separate unknown-address rate-limit bucket", () => {
    expect(API_LIMITS.ipPerMinute).toBe(20);
    expect(API_LIMITS.ipUnknownPerMinute).toBe(1200);
    expect(OPENAPI_DOCUMENT.info.description).toContain("20 a minute per known address for all requests");
    expect(OPENAPI_DOCUMENT.info.description).toContain("1200 a minute when the address is unknown");
  });

  test("documents the same query search limits the routes enforce", () => {
    const projectQ = OPENAPI_DOCUMENT.paths["/api/v1/projects"].get.parameters.find((p) => p.name === "q");
    const builderQ = OPENAPI_DOCUMENT.paths["/api/v1/builders"].get.parameters.find((p) => p.name === "q");
    expect(projectQ?.schema.maxLength).toBe(PROJECT_SEARCH_MAX);
    expect(builderQ?.schema.maxLength).toBe(BUILDER_SEARCH_MAX);
  });

  test("every operation is GET: the document has no write method", () => {
    for (const { method } of operations()) expect(method).toBe("get");
  });

  test("an authenticated operation needs a scope, and a key is named as bearer", () => {
    for (const { path, op } of operations()) {
      const anonymous = (op.security ?? []).some((s) => typeof s === "object" && s !== null && Object.keys(s).length === 0);
      if (anonymous) {
        expect(["/api/v1/docs", "/api/v1/openapi.yaml"]).toContain(path);
        expect(op["x-required-scope"]).toBeUndefined();
      } else {
        expect(op.security).toEqual([{ bearerAuth: [] }]);
        expect(op["x-required-scope"]).toBeDefined();
      }
    }
  });

  test("the scope in each route file is the one the document states", async () => {
    const documented = new Map(operations().map(({ path, op }) => [path, op["x-required-scope"]]));
    for (const file of await v1RouteFiles()) {
      const text = await Bun.file(join(V1_DIR, file)).text();
      const used = /apiRoute\(\{[^}]*\bscope:\s*"(\w+)"/.exec(text)?.[1];
      const path = toOpenApiPath(routePathFromFile(`v1/${file}`));
      expect({ path, scope: documented.get(path) }).toEqual({ path, scope: used });
    }
  });

  test("track levels need the profile scope, not hours", () => {
    expect(OPENAPI_DOCUMENT.paths["/api/v1/me/tracks"].get["x-required-scope"]).toBe("profile");
    expect(OPENAPI_DOCUMENT.paths["/api/v1/me/hours"].get["x-required-scope"]).toBe("hours");
  });

  test("a builder list item does not claim the detail-only project count", () => {
    const success = OPENAPI_DOCUMENT.paths["/api/v1/builders"].get.responses["200"] as {
      content: Record<string, { schema: Record<string, unknown> }>;
    };
    const list = success.content["application/json"].schema;
    const listProperties = list.properties as Record<string, { items?: { $ref?: string } }>;
    const ref = listProperties.items?.items?.$ref ?? "";
    const schemaName = ref.split("/").at(-1) ?? "";
    const item = (OPENAPI_DOCUMENT.components.schemas as Record<string, { properties?: Record<string, unknown> }>)[schemaName];
    expect(Object.keys(item?.properties ?? {}).sort()).toEqual(["bio", "handle", "joinedAt"]);
    expect(Object.keys(OPENAPI_DOCUMENT.components.schemas.BuilderDetail.properties).sort()).toEqual(["bio", "handle", "joinedAt", "projectCount"]);
  });

  test("documents nested export fields without including API key secrets", () => {
    const schema = successSchema("/api/v1/me/export");
    const properties = schema?.properties as Record<string, Record<string, unknown>>;
    const profile = properties.profile?.properties as Record<string, unknown>;
    expect(Object.keys(profile).sort()).toEqual([
      "avatar", "bio", "birthday", "displayName", "email", "handle", "hackClubAuthId", "hackClubAuthSyncedAt", "id",
      "joinedAt", "slackId", "statsVisible", "verificationStatus",
    ].sort());
    expect(profile.birthday).toEqual({ type: ["string", "null"], format: "date-time" });

    const apiKeys = properties.apiKeys?.items as { properties?: Record<string, unknown> };
    expect(Object.keys(apiKeys.properties ?? {}).sort()).toEqual([
      "createdAt", "expiresAt", "id", "lastUsedAt", "name", "prefix", "revokedAt", "scopes",
    ]);
    expect(apiKeys.properties).not.toHaveProperty("hash");
    expect(apiKeys.properties).not.toHaveProperty("plaintext");

    const facts = properties.slackBot?.properties as Record<string, { items?: { properties?: Record<string, unknown> } }>;
    expect(Object.keys(facts.memoryFacts?.items?.properties ?? {}).sort()).toEqual(["createdAt", "text", "updatedAt"]);
  });

  test("the bearer scheme is declared", () => {
    expect(OPENAPI_DOCUMENT.components.securitySchemes.bearerAuth.scheme).toBe("bearer");
  });
});

describe("reference page", () => {
  const html = renderDocsHtml();

  test("is one self-contained document with no script and no external file", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.toLowerCase()).not.toContain("<script");
    expect(html).not.toMatch(/<link[^>]+href="https?:/i);
    expect(html).not.toMatch(/src="https?:/i);
  });

  test("names every endpoint, the scopes, the limits and a curl example", () => {
    for (const path of Object.keys(OPENAPI_DOCUMENT.paths)) expect(html).toContain(escapeHtml(path));
    expect(html).toContain("Authorization: Bearer");
    expect(html).toContain("curl");
    expect(html).toContain("<code>stats</code>");
    expect(html).toContain("60 requests a minute");
    expect(html).toContain("20 requests a minute per known address for all requests");
    expect(html).toContain("1200 requests a minute when the address is unknown");
  });

  test("never shows a write verb as an endpoint", () => {
    expect(html).not.toMatch(/<span class="verb">(POST|PUT|PATCH|DELETE)</);
  });

  test("escapes values", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
  });
});
