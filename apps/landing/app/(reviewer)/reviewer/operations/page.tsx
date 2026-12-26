import Link from "next/link";
import { db } from "@/lib/platform/db";
import { operationStatus } from "@/lib/reviewer/program-operations";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { ActionButton, Badge, Callout, Card, CardHeader, Checkbox, Details, EmptyRow, EmptyState, Field, Input, Mono, PageHeader, Pagination, Table } from "@/reviewer-dash/app/_ui/ui";
import { controlOperation, createOperation } from "./actions";
import "./operations.css";

const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const AUDIT_LIMIT = 12;
const PAGE_SIZE = 25;
const tone = { Scheduled: "info", Active: "success", Paused: "warning", Ended: "neutral" } as const;

export default async function OperationsPage({ searchParams }: {
  searchParams: Promise<{ slug?: string; page?: string; ok?: string; error?: string }>;
}) {
  await requirePage("owner");
  const query = await searchParams;
  const now = new Date();
  const [total, active] = await Promise.all([
    db().programOperation.count(),
    db().programOperation.findFirst({
      where: {
        endsAt: { gt: now },
        endedAt: null,
        OR: [{ pausedAt: { not: null } }, { startsAt: { lte: now } }],
      },
      orderBy: [{ startsAt: "desc" }, { slug: "asc" }],
    }),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(parseInt(query.page ?? "1", 10) || 1, 1), totalPages);
  const start = (page - 1) * PAGE_SIZE;
  const [operations, requested] = await Promise.all([
    db().programOperation.findMany({
      skip: start,
      take: PAGE_SIZE,
      orderBy: [{ startsAt: "desc" }, { slug: "asc" }],
    }),
    query.slug ? db().programOperation.findUnique({ where: { slug: query.slug } }) : Promise.resolve(null),
  ]);
  // With no ?slug, open the one in progress (Active or Paused) rather than the latest to start, which may be a future one.
  const selected = requested ?? active ?? operations[0];
  const hrefFor = (nextPage: number) => `/operations?page=${nextPage}${selected ? `&slug=${encodeURIComponent(selected.slug)}` : ""}`;
  const audit = selected ? await db().auditEvent.findMany({
    where: { targetType: "operation", targetId: selected.id },
    orderBy: { createdAt: "desc" },
    take: AUDIT_LIMIT,
  }) : [];
  const people = audit.length ? await db().person.findMany({
    where: { id: { in: [...new Set(audit.map((event) => event.actorId))] } },
    select: { id: true, displayName: true },
  }) : [];
  const names = new Map(people.map((person) => [person.id, person.displayName]));
  const status = selected ? operationStatus(selected, now) : null;

  return (
    <div className="ops-page flex flex-col gap-6">
      <PageHeader title="Operations" description="Schedule operations and track their status and audit history. All times are UTC." />
      <Callout tone="info">Builders do not see operations yet: scheduling, pausing or ending one changes nothing for them.</Callout>
      {query.error ? <Callout tone="danger">{query.error}</Callout> : null}
      {query.ok ? <Callout tone="success">{query.ok}</Callout> : null}
      {operations.length ? (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-3">
            <Card padding="flush">
              <CardHeader title="Operation schedule" count={total} />
              <ul aria-label="Operations">
                {operations.map((operation) => {
                  const state = operationStatus(operation, now);
                  const current = operation.id === selected?.id;
                  return (
                    <li key={operation.id} className="hc-list-row">
                      <Link
                        href={`/operations?page=${page}&slug=${encodeURIComponent(operation.slug)}`}
                        aria-current={current ? "page" : undefined}
                        className="ops-row"
                      >
                        <span className="flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate font-medium">{operation.name}</span>
                          <Badge tone={tone[state]}>{state}</Badge>
                        </span>
                        <span className="hc-muted ops-when text-xs">{dateTime.format(operation.startsAt)} to {dateTime.format(operation.endedAt ?? operation.endsAt)} UTC</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
            {total > 0 ? (
              <p className="hc-caption text-sm">Showing {start + 1} to {Math.min(start + PAGE_SIZE, total)} of {total}</p>
            ) : null}
            {totalPages > 1 ? <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} /> : null}
          </div>
          {selected && status ? (
            <div className="flex min-w-0 flex-col gap-5">
              <Card>
                <CardHeader title={selected.name} />
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={tone[status]}>{status}</Badge>
                  <Mono>{selected.slug}</Mono>
                </div>
                <p className="mt-3 mb-1">{dateTime.format(selected.startsAt)} to {dateTime.format(selected.endedAt ?? selected.endsAt)} UTC</p>
                {selected.pausedAt && status === "Paused" ? <p className="hc-muted mb-1 text-sm">Paused since {dateTime.format(selected.pausedAt)} UTC.</p> : null}
                {status !== "Ended" ? (
                  <div className="ops-controls mt-4 flex flex-col gap-4">
                    {status !== "Scheduled" ? (
                      <form action={controlOperation} className="flex flex-col gap-3">
                        <OperationFields slug={selected.slug} version={selected.version} control={status === "Paused" ? "resume" : "pause"} />
                        <ReasonField />
                        <ActionButton variant="outline">{status === "Paused" ? "Resume operation" : "Pause operation"}</ActionButton>
                      </form>
                    ) : null}
                    <div className="ops-secondary">
                    <Details summary="Edit schedule or name">
                      <form action={controlOperation} className="flex flex-col gap-3">
                        <OperationFields slug={selected.slug} version={selected.version} control="edit" />
                        <Field label="Name"><Input name="name" defaultValue={selected.name} required maxLength={120} /></Field>
                        {now < selected.startsAt ? <Field label="Start (UTC)"><Input name="startsAt" type="datetime-local" defaultValue={selected.startsAt.toISOString().slice(0, 16)} required /></Field> : null}
                        <Field label="End (UTC)"><Input name="endsAt" type="datetime-local" defaultValue={selected.endsAt.toISOString().slice(0, 16)} required /></Field>
                        <ReasonField />
                        <ActionButton>Save settings</ActionButton>
                      </form>
                    </Details>
                    <Details summary="Extend operation">
                      <form action={controlOperation} className="flex flex-col gap-3">
                        <OperationFields slug={selected.slug} version={selected.version} control="extend" />
                        <Field label="New end (UTC)"><Input name="endsAt" type="datetime-local" required /></Field>
                        <ReasonField />
                        <ActionButton>Extend</ActionButton>
                      </form>
                    </Details>
                    {status !== "Scheduled" && (
                      <Details summary="End operation now">
                        <form action={controlOperation} className="flex flex-col gap-3">
                          <OperationFields slug={selected.slug} version={selected.version} control="end" />
                          <Checkbox name="confirmEnd" value="yes" required label="Confirm early end" />
                          <ReasonField />
                          <ActionButton variant="danger">End operation</ActionButton>
                        </form>
                      </Details>
                    )}
                    </div>
                  </div>
                ) : <p className="hc-muted text-sm">This operation has ended and can no longer be changed.</p>}
              </Card>
              <Card padding="flush">
                <CardHeader title="Audit history" count={audit.length} />
                <p className="hc-muted px-4 py-3 text-sm">Changes to {selected.name}, newest first. The latest {AUDIT_LIMIT} are shown.</p>
                <Table headers={["Time (UTC)", "Action", "Changed by", "Reason"]}>
                  {!audit.length ? <EmptyRow colSpan={4} title="No changes recorded for this operation" /> : null}
                  {audit.map((event) => (
                    <tr key={event.id}>
                      <td className="whitespace-nowrap">{dateTime.format(event.createdAt)}</td>
                      <td>{event.action.replace("operation.", "")}</td>
                      <td>{names.get(event.actorId) ?? "Former staff member"}</td>
                      <td>{event.reason}</td>
                    </tr>
                  ))}
                </Table>
              </Card>
            </div>
          ) : null}
        </div>
      ) : (
        <Card>
          <EmptyState title="No operations scheduled">Use the form below to schedule the first operation.</EmptyState>
        </Card>
      )}
      {operations.length ? (
        <Card className="ops-flat">
          <Details summary="Schedule a new operation" open={Boolean(query.error) && !query.slug}>
            <div className="pt-3">
              <form action={createOperation} className="flex flex-col gap-3">
                <Field label="Name"><Input name="name" required maxLength={120} /></Field>
                <Field label="Slug"><Input name="slug" required maxLength={64} pattern="[a-z0-9][a-z0-9\-]{0,63}" /></Field>
                <Field label="Start (UTC)"><Input name="startsAt" type="datetime-local" required /></Field>
                <Field label="End (UTC)"><Input name="endsAt" type="datetime-local" required /></Field>
                <ReasonField name="reason" />
                <ActionButton>Create operation</ActionButton>
              </form>
            </div>
          </Details>
        </Card>
      ) : (
        <Card>
          <CardHeader title="Create operation" />
          <form action={createOperation} className="flex flex-col gap-3">
            <Field label="Name"><Input name="name" required maxLength={120} /></Field>
            <Field label="Slug"><Input name="slug" required maxLength={64} pattern="[a-z0-9][a-z0-9\-]{0,63}" /></Field>
            <Field label="Start (UTC)"><Input name="startsAt" type="datetime-local" required /></Field>
            <Field label="End (UTC)"><Input name="endsAt" type="datetime-local" required /></Field>
            <ReasonField name="reason" />
            <ActionButton>Create operation</ActionButton>
          </form>
        </Card>
      )}
    </div>
  );
}

function OperationFields({ slug, version, control }: { slug: string; version: number; control: string }) {
  return <>
    <input type="hidden" name="slug" value={slug} />
    <input type="hidden" name="version" value={version} />
    <input type="hidden" name="control" value={control} />
  </>;
}

// Every creation and control change is audited with a written reason. The server checks the same 10-character minimum.
function ReasonField({ name = "note" }: { name?: string }) {
  return (
    <Field label="Reason" hint="At least 10 characters. Saved in the audit history.">
      <Input name={name} required minLength={10} maxLength={500} />
    </Field>
  );
}
