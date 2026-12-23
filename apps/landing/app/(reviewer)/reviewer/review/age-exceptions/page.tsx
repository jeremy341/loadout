import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { QueuePagination } from "../(tabs)/QueuePagination";
import { paginate, type Query } from "../(tabs)/queue-view";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listAgeExceptions } from "@/lib/platform/records-data";
import { MAX_JUSTIFICATION, MIN_JUSTIFICATION } from "@/lib/reviewer/desk/records-age";
import { ActionButton, Card, CardHeader, EmptyState, Field, Flash, Input, Mono, Table, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { addAgeException } from "./actions";

export const metadata = { title: "Age exceptions" };
export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  "invalid-handle": "Enter a handle.",
  "short-justification": `Write a justification of at least ${MIN_JUSTIFICATION} characters.`,
  "long-justification": `Keep the justification under ${MAX_JUSTIFICATION} characters.`,
  "project-id-too-long": "That ship number is too long.",
  "unknown-builder": "No builder has that handle.",
  duplicate: "This handle already has an exception.",
  "unknown-project": "That project does not exist.",
  "project-builder-mismatch": "That project belongs to someone else.",
  failed: "Could not add that age exception. Check the details and try again.",
};

export default async function ReviewAgeExceptionsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await requirePage("owner");
  const query = await searchParams;
  const exceptions = await listAgeExceptions();
  const pagination = paginate(exceptions, query);
  const errorCode = typeof query.error === "string" ? query.error : "";
  const error = ERROR_MESSAGES[errorCode] ?? null;
  const created = query.created === "1";
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="age-exceptions" description="Builders kept in the program outside ages 13 to 18, and why. Every exception needs a reason." readOnlyNote={false} />
      {(error || created) && (
        <div role={error ? "alert" : "status"}>
          <Flash error={error} ok={created ? "Age exception added." : null} />
        </div>
      )}
      <Card padding="flush">
        <CardHeader title="Age exceptions" icon="important" count={exceptions.length} />
        {exceptions.length === 0 ? (
          <EmptyState title="No age exceptions" icon="checkmark" />
        ) : (
          <Table headers={["Builder", "Ship", "Justification"]}>
            {pagination.rows.map((item) => {
              return (
                <tr key={item.id} className="align-top">
                  <td className="whitespace-nowrap font-bold"><Mono>@{item.handle}</Mono></td>
                  <td className="whitespace-nowrap">{item.ship ? <Mono>{item.ship}</Mono> : "—"}</td>
                  <td className="max-w-xl whitespace-normal">{item.justification}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      {exceptions.length > 0 && <QueuePagination pagination={pagination} path="/review/age-exceptions" />}
      <Card>
        <CardHeader title="Add an exception" icon="plus" />
        <form action={addAgeException} className="flex flex-col gap-4">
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
          <div>
            <ActionButton variant="outline" pendingLabel="Adding...">Add exception</ActionButton>
          </div>
        </form>
      </Card>
    </div>
  );
}
