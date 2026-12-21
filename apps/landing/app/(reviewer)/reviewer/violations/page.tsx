import { requirePage } from "@/reviewer-dash/lib/guard";
import { BuilderName } from "@/reviewer-dash/app/_components/BuilderName";

import { listViolations } from "@/reviewer-dash/lib/db";
import { moderationSamplesOn } from "@/reviewer-dash/lib/sample/moderation";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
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
  Pagination,
  Quote,
  Table,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const PER = 20;

export default async function ViolationsPage({
  searchParams,
}: {
  searchParams: Promise<{ rule?: string; q?: string; page?: string; ok?: string; error?: string }>;
}) {
  const access = await requirePage("moderator");
  const owner = access.isOwner;
  const { rule, q, page, ok, error } = await searchParams;
  const [all, samplePreview] = await Promise.all([listViolations(500), moderationSamplesOn(["violation"])]);

  // Violations are filed under a LOADOUT rule (Kindness, Own work, Safety, Privacy, Fair play, Other).
  const counts = new Map<string, number>(RULE_KINDS.map((name) => [ruleSlug(name), 0]));
  for (const v of all) counts.set(ruleSlug(v.kind), (counts.get(ruleSlug(v.kind)) ?? 0) + 1);

  const query = (q ?? "").trim().toLowerCase();
  let rows = all;
  if (rule && counts.has(rule)) rows = rows.filter((v) => ruleSlug(v.kind) === rule);
  if (query)
    rows = rows.filter(
      (v) => (v.users?.display_name || "").toLowerCase().includes(query) || (v.content ?? "").toLowerCase().includes(query),
    );

  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / PER));
  const cur = Math.min(Math.max(parseInt(page ?? "1", 10) || 1, 1), pages);
  const start = (cur - 1) * PER;
  const slice = rows.slice(start, start + PER);

  const activeKind = rule && counts.has(rule) ? rule : "all";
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
        count={all.length}
        description="Every recorded breach of a LOADOUT rule, newest first."
      />
      {samplePreview && <DataNote kind="sample">These violation rows are preview records; changes are not saved to the database.</DataNote>}
      <Flash error={error} ok={ok} />

      <div>
        <FilterBar q={q} placeholder="Search handle or text">
          {activeKind !== "all" && <input type="hidden" name="rule" value={activeKind} />}
        </FilterBar>

        <Card padding="flush">
          <LinkTabs
            active={activeKind}
            tabs={[
              { key: "all", href: withParams({ rule: "all" }), label: "All", count: all.length },
              ...RULE_KINDS.map((name) => ({
                key: ruleSlug(name),
                href: withParams({ rule: ruleSlug(name) }),
                label: name,
                count: counts.get(ruleSlug(name)) ?? 0,
              })),
            ]}
          />
          <Table headers={["Builder", "What happened", "Rule", "When", "Action"]}>
            {slice.map((v) => {
              const name = v.users?.display_name || v.user_id;
              return (
                <tr key={v.id}>
                  <td>
                    <BuilderName id={v.user_id} linked={owner}>
                      {name}
                    </BuilderName>
                  </td>
                  <td className="max-w-md break-words">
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
                      <div className="mt-2 flex flex-col gap-2">
                        <WarnForm userId={v.user_id} compact />
                        <BanForm userId={v.user_id} compact />
                      </div>
                    </details>
                  </td>
                </tr>
              );
            })}
            {slice.length === 0 && (
              <EmptyRow colSpan={5} title="No violations match" icon="search">
                Try a different filter or search.
              </EmptyRow>
            )}
          </Table>
        </Card>

        <Pagination page={cur} totalPages={pages} hrefFor={(p) => withParams({ page: String(p) })} />
      </div>
    </div>
  );
}
