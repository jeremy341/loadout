import { headers } from "next/headers";
import { databaseConfigured, db } from "@/lib/platform/db";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listActiveTokens, listTokensFor } from "@/reviewer-dash/lib/mcp/tokenStore";
import { toolsFor } from "@/reviewer-dash/lib/mcp/tools";
import { MAX_ACTIVE_TOKENS, MAX_TTL_DAYS, tokenState, type McpTokenRow } from "@/reviewer-dash/lib/mcp/tokens";
import { Badge, Card, CardHeader, Muted, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { McpTokens, type TokenView } from "./McpTokens";

// Ported from Pixl's app/mcp/page.tsx. LOADOUT changes: tokens belong to a Person id, an owner sees other people's tokens by display
// name, the endpoint address is this review host's own, and without a database the page says that tokens cannot be made.

export const metadata = { title: "MCP" };
export const dynamic = "force-dynamic";

async function endpoint(): Promise<string> {
  const h = await headers();
  const host = h.get("host") ?? "";
  const local = /^[^:]*localhost(:\d+)?$/i.test(host);
  return `${local ? "http" : "https"}://${host}/api/mcp`;
}

// The token lists, as the client component shows them. Kept out of the page component: it reads the clock.
async function tokenViews(personId: string, isOwner: boolean): Promise<{ mine: TokenView[]; others: TokenView[] }> {
  const now = Date.now();
  const [mine, everyone] = await Promise.all([listTokensFor(personId), isOwner ? listActiveTokens() : Promise.resolve([])]);
  const others = everyone.filter((t) => t.person_id !== personId);
  const names = new Map(
    others.length === 0
      ? []
      : (
          await db().person.findMany({
            where: { id: { in: [...new Set(others.map((t) => t.person_id))] } },
            select: { id: true, displayName: true },
          })
        ).map((p) => [p.id, p.displayName] as const),
  );
  const toView = (t: McpTokenRow): TokenView => ({
    id: t.id,
    label: t.label,
    prefix: t.prefix,
    createdAt: t.created_at,
    expiresAt: t.expires_at,
    lastUsedAt: t.last_used_at,
    state: tokenState(t, now),
    owner: names.get(t.person_id) ?? t.person_id,
  });
  return { mine: mine.map(toView), others: others.map(toView) };
}

export default async function McpPage() {
  const access = await requirePage("staff");
  const personId = access.session.personId;
  const tools = toolsFor(access);
  const header = (
    <PageHeader
      title="MCP access"
      description="Let Claude Code, Codex, T3 Code or another MCP client read the reviewer site for you. It can do exactly what your role can, and never sees builder personal details."
    />
  );
  const toolList = (
    <Card>
      <CardHeader title="Tools your role unlocks" count={tools.length} />
      <ul className="flex flex-col gap-2">
        {tools.map((t) => (
          <li key={t.name} className="flex flex-wrap items-baseline gap-2">
            <code className="hc-mono">{t.name}</code>
            <Badge outline>{typeof t.requirement === "string" ? t.requirement : "review"}</Badge>
            {t.write && <Badge tone="warning">changes data</Badge>}
            <Muted>{t.title}</Muted>
          </li>
        ))}
      </ul>
    </Card>
  );

  if (!databaseConfigured()) {
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        {header}
        <NotAvailableYet>Tokens are kept in the database, and none is configured here, so no token can be made.</NotAvailableYet>
        {toolList}
      </div>
    );
  }

  const { mine, others } = await tokenViews(personId, access.isOwner);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      {header}
      <McpTokens
        mine={mine}
        everyone={others}
        endpoint={await endpoint()}
        activeLimit={MAX_ACTIVE_TOKENS}
        maxDays={MAX_TTL_DAYS}
        isOwner={access.isOwner}
      />
      {toolList}
    </div>
  );
}
