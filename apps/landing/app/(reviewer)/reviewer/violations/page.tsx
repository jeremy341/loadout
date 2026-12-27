import "@/reviewer-dash/app/_ui/stacked-table.css";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { BuilderName } from "@/reviewer-dash/app/_components/BuilderName";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";

import { pageViolations } from "@/reviewer-dash/lib/db";
import { BanForm, WarnForm } from "@/reviewer-dash/app/_components/Moderate";
import { RULE_KINDS, ruleSlug } from "@/reviewer-dash/lib/sample/moderation-data";
import {
  Badge,
  Card,
  EmptyRow,
  FilterBar,
  Flash,
  LinkTabs,
  Muted,
  PageHeader,
  Quote,
  Table,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

export default async function ViolationsPage({
  searchParams,
}: {
  searchParams: Promise<{ rule?: string; q?: string; page?: string; ok?: string; error?: string }>;
}) {
  const access = await requirePage("moderator");
  const owner = access.isOwner;
  const { rule, q, page, ok, error } = await searchParams;
  // Violations are filed under a LOADOUT rule (Kindness, Own work, Safety, Privacy, Fair play, Other).
  const activeKind = rule && RULE_KINDS.some((name) => ruleSlug(name) === rule) ? rule : "all";
  const found = await pageViolations({ rule: activeKind, query: q ?? "", page });
  const { rows, counts, all } = found;

  const withParams = (over: Record<string, string>) => {
    const k = over.rule ?? activeKind;
    const p = new URLSearchParams();
    if (k !== "all") p.set("rule", k);
    const qq = over.q ?? q;
    if (qq) p.set("q", qq);
    if (over.page && over.page !== "1") p.set("page", over.page);
    const s = p.toString();
    return s ? `/violations?${s}` : "/violations";
  };

  return (
    <div className="flex flex-col gap-6 [&>header]:mb-0">
      <PageHeader
        title="Violations"
        count={all}
        description="Every recorded breach of a LOADOUT rule, newest first."
      />
      <Flash error={error} ok={ok} />

      <div>
        <FilterBar q={q} placeholder="Search handle or text">
          {activeKind !== "all" && <input type="hidden" name="rule" value={activeKind} />}
        </FilterBar>

        <Card padding="flush">
          <LinkTabs
            active={activeKind}
            tabs={[
              { key: "all", href: withParams({ rule: "all" }), label: "All", count: all },
              ...RULE_KINDS.map((name) => ({
                key: ruleSlug(name),
                href: withParams({ rule: ruleSlug(name) }),
                label: name,
                count: counts.get(ruleSlug(name)) ?? 0,
              })),
            ]}
          />
          <div className="stk">
            <Table headers={["Builder", "What happened", "Rule", "When", "Action"]}>
              {rows.map((v) => {
                const name = v.users?.display_name || v.user_id;
                return (
                  <tr key={v.id}>
                    <td>
                      <BuilderName id={v.user_id} linked={owner}>
                        {name}
                      </BuilderName>
                    </td>
                    <td className="max-w-md break-words" data-wide>
                      <Quote>{v.content}</Quote>
                    </td>
                    <td>
                      <Badge>{v.kind}</Badge>
                    </td>
                    <td className="whitespace-nowrap">
                      <Muted>{formatDateTime(v.created_at)}</Muted>
                    </td>
                    <td>
                      {/* The warn and ban forms are the same ones as before; they sit behind a disclosure so a long list reads as a list. */}
                      <details className="group w-fit max-w-full">
                        <summary
                          className="hc-btn hc-btn-outline hc-btn-sm cursor-pointer list-none before:hidden [&::-webkit-details-marker]:hidden"
                          aria-label={`Moderate ${name}`}
                        >
                          Moderate
                        </summary>
                        <div className="mt-2 flex w-72 max-w-full flex-col gap-2">
                          <WarnForm userId={v.user_id} />
                          <BanForm userId={v.user_id} compact />
                        </div>
                      </details>
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <EmptyRow colSpan={5} title="No violations match" icon="search">
                  Try a different filter or search.
                </EmptyRow>
              )}
            </Table>
          </div>
        </Card>

        <ListPager slot={found} hrefFor={(p) => withParams({ page: String(p) })} />
      </div>
    </div>
  );
}
