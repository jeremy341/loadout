import { requirePage } from "@/reviewer-dash/lib/guard";
import { listPlayers } from "@/reviewer-dash/lib/db";
import { massPlayerAction } from "@/reviewer-dash/app/actions";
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
  Pagination,
  Table,
  TextLink,
  formatDate,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const PER = 25;

// The route is /players (the sample keeps Pixl's path); the page says builders.
export default async function PlayersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; done?: string; error?: string }>;
}) {
  const access = await requirePage("owner");
  const { q, page, done, error } = await searchParams;
  const all = await listPlayers(q);

  const total = all.length;
  const pages = Math.max(1, Math.ceil(total / PER));
  const cur = Math.min(Math.max(parseInt(page ?? "1", 10) || 1, 1), pages);
  const start = (cur - 1) * PER;
  const players = all.slice(start, start + PER);
  const qp = (n: number) => `/players?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  // Accounts and sample builders can share the list; a "Sample" badge keeps a fixture from passing for an account.
  const mixed = all.some((p) => p.live) && all.some((p) => !p.live);

  const canWarn = access.isOwner;
  const canNotify = access.isOwner;
  const canBan = access.isOwner;
  const defaultAction = canWarn ? "warn" : canNotify ? "notify" : "ban";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <PageHeader title="Builders" count={total} />
        <Flash error={error} ok={done} />
        <FilterBar q={q} placeholder="Search builders by name or handle" />
      </div>

      <form action={massPlayerAction} className="flex flex-col gap-6">
        <input type="hidden" name="back" value={qp(cur)} />

        <Card>
          <CardHeader title="Mass action" icon="people-3" />
          <p className="hc-caption mb-4 text-sm">Tick builders below, then apply the action to all of them at once.</p>
          <div className="hc-align-fields grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[9rem_minmax(0,1fr)_16rem_9rem_auto]">
            <Field label="Action">
              <NativeSelect name="massAction" defaultValue={defaultAction}>
                {canWarn && <option value="warn">Warn</option>}
                {canNotify && <option value="notify">Notify</option>}
                {canBan && <option value="ban">Propose ban</option>}
                {canBan && <option value="unban">Lift bans</option>}
              </NativeSelect>
            </Field>
            <Field label="Message / reason" hint="Required for ban and notify" className="sm:col-span-2 xl:col-span-1">
              <Input name="message" maxLength={1000} placeholder="Sent to every selected builder" />
            </Field>
            <Field label="Title" hint="Notify only">
              <Input name="title" maxLength={100} placeholder="Message from the LOADOUT team" />
            </Field>
            <Field label="Ban length" hint="Proposals only">
              <NativeSelect name="days" defaultValue="7">
                <option value="1">1 day</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="0">Permanent</option>
              </NativeSelect>
            </Field>
            <div className="sm:col-span-2 xl:col-span-1 [&>button]:w-full xl:[&>button]:w-auto">
              <MassActionButton noun="builder" variant="danger" pendingLabel="Applying..." />
            </div>
          </div>
        </Card>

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
                  <td>{p.activeBan ? <Badge tone="danger">Banned</Badge> : <Badge tone="success">OK</Badge>}</td>
                  <td>
                    <Muted>
                      <Mono>{formatDate(p.created_at)}</Mono>
                    </Muted>
                  </td>
                </tr>
              ))}
              {players.length === 0 && (
                <EmptyRow colSpan={6} title="No builders found" icon="search">
                  Try a different handle.
                </EmptyRow>
              )}
            </Table>
            </div>
          </Card>
          {total > 0 && (
            <p className="hc-caption mt-3 text-sm">
              Showing {start + 1} to {Math.min(start + PER, total)} of {total}
            </p>
          )}
        </div>
      </form>

      <Pagination page={cur} totalPages={pages} hrefFor={qp} />
    </div>
  );
}
