import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { QueuePagination } from "../(tabs)/QueuePagination";
import { paginate, type Query } from "../(tabs)/queue-view";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listAgeExceptions } from "@/lib/platform/records-data";
import { MAX_JUSTIFICATION, MIN_JUSTIFICATION } from "@/lib/reviewer/desk/records-age";
import { ActionButton, Card, CardHeader, Details, EmptyState, Field, Flash, Input, Mono, Table, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { addAgeException, deleteAgeException } from "./actions";
import { DeskForm } from "../../fulfillment/DeskForm";
import "../../fulfillment/desk.css";

export const metadata = { title: "Age exceptions" };
export const dynamic = "force-dynamic";

export default async function ReviewAgeExceptionsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requirePage("owner");
  const query = await searchParams;
  const exceptions = await listAgeExceptions();
  const pagination = paginate(exceptions, query);
  const removed = query.removed === "1";
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="age-exceptions" description="Builders kept in the program outside ages 13 to 18, and why. Every exception needs a reason." />
      {removed && (
        <div role="status">
          <Flash ok="Age exception removed." />
        </div>
      )}
      <Card padding="flush">
        <CardHeader title="Age exceptions" icon="important" count={exceptions.length} />
        {exceptions.length === 0 ? (
          <EmptyState title="No age exceptions" icon="checkmark" />
        ) : (
          <Table headers={["Builder", "Ship", "Justification", <span key="actions" className="sr-only">Actions</span>]}>
            {pagination.rows.map((item) => {
              return (
                <tr key={item.id} className="align-top">
                  <td className="whitespace-nowrap font-bold"><Mono>@{item.handle}</Mono></td>
                  <td className="whitespace-nowrap">{item.ship ? <Mono>{item.ship}</Mono> : "—"}</td>
                  <td className="max-w-xl whitespace-normal">{item.justification}</td>
                  <td>
                    <form action={deleteAgeException} className="flex justify-end">
                      <input type="hidden" name="id" value={item.id} />
                      <ActionButton variant="ghost" size="sm" pendingLabel="Removing..." confirm={`Remove the age exception for @${item.handle}?`}>
                        Remove
                      </ActionButton>
                    </form>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      {exceptions.length > 0 && <QueuePagination pagination={pagination} path="/review/age-exceptions" />}
      <Details summary="Add an exception">
        <DeskForm action={addAgeException} submit="Add exception" pending="Adding..." variant="outline">
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
            <Field label="Builder handle" hint="The handle they sign in with.">
              <Input name="handle" autoComplete="off" maxLength={33} required />
            </Field>
            <Field label="Ship number (optional)" hint="The # number on the desk. Leave blank for a builder-wide exception.">
              <Input name="projectId" autoComplete="off" maxLength={64} placeholder="#100003" />
            </Field>
          </div>
          <Field label="Justification" hint={`${MIN_JUSTIFICATION}–${MAX_JUSTIFICATION} characters`}>
            <Textarea name="justification" minLength={MIN_JUSTIFICATION} maxLength={MAX_JUSTIFICATION} rows={4} required />
          </Field>
        </DeskForm>
      </Details>
    </div>
  );
}
