import { requirePage } from "@/reviewer-dash/lib/guard";
import { pagePlayers } from "@/reviewer-dash/lib/playerList";
import { ListPager } from "@/reviewer-dash/app/_components/ListPager";
import { massPlayerAction } from "@/reviewer-dash/app/actions";
import { RULE_KINDS } from "@/lib/platform/rule-kinds";
import { SelectAllBox, RowSelect, MassActionButton } from "@/reviewer-dash/app/_components/MassSelect";
import {
  Badge,
  Card,
  CardHeader,
  EmptyRow,
  FilterBar,
  Field,
  Flash,
  Input,
  Mono,
  Muted,
  NativeSelect,
  PageHeader,
  Table,
  TextLink,
  formatDate,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

// The route is /players (the sample keeps Pixl's path); the page says builders.
export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; banned?: string; done?: string; error?: string }>;
}) {
  const access = await requirePage("owner");
  const { q, page, banned, done, error } = await searchParams;
  const bannedOnly = banned === "1";
  const found = await pagePlayers(q, page, undefined, bannedOnly);
  const { rows: players, total, mixed } = found;
  const qp = (n: number) => `/players?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}${bannedOnly ? "&banned=1" : ""}`;

  // Accounts and sample builders can share the list; a "Sample" badge keeps a fixture from passing for an account.
  const canWarn = access.isOwner;
  const canNotify = access.isOwner;
  const canBan = access.isOwner;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <PageHeader title="Builders" count={total} description="Tick builders to warn, notify or propose a ban for several at once." />
        <Flash error={error} ok={done} />
        <FilterBar q={q} placeholder="Search builders by name or handle">
          <label className="hc-check">
            <input key={String(bannedOnly)} type="checkbox" name="banned" value="1" defaultChecked={bannedOnly} />
            <span>Banned only</span>
          </label>
        </FilterBar>
      </div>

      <form action={massPlayerAction} className="group/mass flex flex-col gap-6">
        <input type="hidden" name="back" value={qp(found.page)} />

        {/* Only once a builder is ticked, and only the fields the picked action reads. Both are CSS (:has), so no script is needed. */}
        <div className="hidden group-has-[[data-row-select]:checked]/mass:block">
          <Card>
            <CardHeader title="Mass action" icon="people-3" />
            <div className="hc-align-fields flex flex-wrap items-end gap-3">
              <Field label="Action" className="w-36">
                <NativeSelect name="massAction" defaultValue="" required>
                  <option value="">Choose an action</option>
                  {canWarn && <option value="warn">Warn</option>}
                  {canNotify && <option value="notify">Notify</option>}
                  {canBan && <option value="ban">Propose ban</option>}
                  {canBan && <option value="unban">Lift bans</option>}
                </NativeSelect>
              </Field>
              <div className="hidden group-has-[option[value=warn]:checked]/mass:block">
                <Field label="Rule" className="w-36">
                  <NativeSelect name="kind" defaultValue="Other">
                    {RULE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {kind}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </div>
              <div className="hidden min-w-60 flex-1 group-has-[option[value=notify]:checked]/mass:block">
                <Field label="Title">
                  <Input name="title" maxLength={100} placeholder="Message from the LOADOUT team" />
                </Field>
              </div>
              <div className="min-w-60 flex-1 group-has-[option[value=unban]:checked]/mass:hidden">
                <Field label="Message / reason" hint="Required for ban and notify">
                  <Input name="message" maxLength={1000} placeholder="Sent to every selected builder" />
                </Field>
              </div>
              <div className="hidden group-has-[option[value=ban]:checked]/mass:block">
                <Field label="Ban length" className="w-36">
                  <NativeSelect name="days" defaultValue="7">
                    <option value="1">1 day</option>
                    <option value="7">7 days</option>
                    <option value="30">30 days</option>
                    <option value="0">Permanent</option>
                  </NativeSelect>
                </Field>
              </div>
              <MassActionButton noun="builder" variant="danger" pendingLabel="Applying..." />
            </div>
          </Card>
        </div>

        <div>
          <Card padding="flush">
            {/* On a phone the Projects and Joined columns drop out, so Builder, Violations and Status fit without sideways scrolling. */}
            <div className="max-sm:[&_td:nth-child(3)]:hidden max-sm:[&_td:nth-child(6)]:hidden max-sm:[&_th:nth-child(3)]:hidden max-sm:[&_th:nth-child(6)]:hidden">
            <Table headers={[<SelectAllBox key="all" />, "Builder", "Projects", "Violations", "Status", "Joined"]}>
              {players.map((p) => (
                <tr key={p.id}>
                  <td className="w-8">
                    <RowSelect id={p.id} label={`Select ${p.display_name || p.id}`} />
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      <TextLink href={`/players/${p.id}`} className="font-bold">
                        {p.display_name || "Unknown"}
                      </TextLink>
                      {mixed && !p.live && <Badge outline>Sample</Badge>}
                    </div>
                    {!p.live && (
                      <div className="text-xs hc-muted">
                        <Mono>{p.id.replace(/^u-/, "")}</Mono>
                      </div>
                    )}
                  </td>
                  <td className="tabular-nums">{p.projectCount}</td>
                  <td className="tabular-nums">
                    {p.violationCount > 0 ? <Badge>{p.violationCount}</Badge> : <Muted>0</Muted>}
                  </td>
                  <td>{p.activeBan ? <Badge tone="danger">Banned</Badge> : null}</td>
                  <td>
                    <Muted>
                      <Mono>{formatDate(p.created_at)}</Mono>
                    </Muted>
                  </td>
                </tr>
              ))}
              {players.length === 0 && (
                <EmptyRow colSpan={6} title="No builders found" icon="search">
                  {bannedOnly ? "Untick Banned only to see everyone." : "Try a different handle."}
                </EmptyRow>
              )}
            </Table>
            </div>
          </Card>
        </div>
      </form>

      <ListPager slot={found} className="-mt-6" hrefFor={qp} />
    </div>
  );
}
