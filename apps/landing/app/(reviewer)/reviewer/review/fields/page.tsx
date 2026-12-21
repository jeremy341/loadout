import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listReviewFields } from "@/lib/platform/review-fields-data";
import { FIELDS_MAX, HELP_MAX, LABEL_MAX, REVIEW_FIELD_KINDS, type ReviewField } from "@/lib/platform/review-fields";
import { TRACKS } from "@/lib/platform/progress";
import { ActionButton, Badge, Card, CardHeader, Checkbox, EmptyState, Field, Flash, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { addReviewField, archiveReviewField, editReviewField, moveField } from "./actions";

export const metadata = { title: "Review fields" };
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<ReviewField["kind"], string> = { checkbox: "Tick box", text: "Text", number: "Number", select: "Choice" };
const OK_MESSAGE: Record<string, string> = {
  added: "Field added.",
  saved: "Field saved.",
  archived: "Field archived. Old reviews keep their answers.",
  restored: "Field restored.",
  moved: "Order saved.",
};

function FieldInputs({ field }: { field?: ReviewField }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        <Field label="Label" hint="What the reviewer is asked.">
          <Input name="label" maxLength={LABEL_MAX} defaultValue={field?.label} required />
        </Field>
        <Field label="Type">
          <NativeSelect name="kind" defaultValue={field?.kind ?? "checkbox"}>
            {REVIEW_FIELD_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Help (optional)" hint="Shown under the label on the review form.">
        <Input name="help" maxLength={HELP_MAX} defaultValue={field?.help} />
      </Field>
      <Field label="Options" hint="For a choice field only, one a line.">
        <Textarea name="options" rows={3} defaultValue={field?.options.join("\n")} />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="hc-label">Tracks</legend>
        <span className="hc-label-hint">Leave all unticked to ask it on every ship.</span>
        <div className="flex flex-wrap gap-3">
          {TRACKS.map((track) => <Checkbox key={track} name="tracks" value={track} label={track} defaultChecked={field?.tracks.includes(track)} />)}
        </div>
      </fieldset>
      <Checkbox name="required" label="Required to approve" defaultChecked={field?.required} />
    </div>
  );
}

function FieldRow({ field, first, last }: { field: ReviewField; first: boolean; last: boolean }) {
  return (
    <li className="hc-list-row p-3">
      <details className="hc-details">
        <summary>
          <span className="min-w-0 flex-1 font-bold">{field.label}</span>
          <Badge tone="neutral">{KIND_LABEL[field.kind]}</Badge>
          {field.required && <Badge tone="warning">Required to approve</Badge>}
          <Badge tone="neutral">{field.tracks.length === 0 ? "Every track" : field.tracks.join(", ")}</Badge>
        </summary>
        <div className="hc-details-body flex flex-col gap-4">
          <form action={editReviewField} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={field.id} />
            <FieldInputs field={field} />
            <div><ActionButton variant="outline" pendingLabel="Saving...">Save field</ActionButton></div>
          </form>
          <div className="flex flex-wrap gap-2">
            {!field.archived && (
              <form action={moveField} className="flex gap-2">
                <input type="hidden" name="id" value={field.id} />
                <ActionButton variant="ghost" size="sm" name="direction" value="up" disabled={first} pendingLabel="Moving...">Move up</ActionButton>
                <ActionButton variant="ghost" size="sm" name="direction" value="down" disabled={last} pendingLabel="Moving...">Move down</ActionButton>
              </form>
            )}
            <form action={archiveReviewField}>
              <input type="hidden" name="id" value={field.id} />
              <input type="hidden" name="archive" value={field.archived ? "0" : "1"} />
              <ActionButton variant="ghost" size="sm" pendingLabel="Saving...">{field.archived ? "Restore" : "Archive"}</ActionButton>
            </form>
          </div>
        </div>
      </details>
    </li>
  );
}

export default async function ReviewFieldsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePage("owner");
  const query = await searchParams;
  const fields = await listReviewFields();
  const live = fields.filter((field) => !field.archived);
  const archived = fields.filter((field) => field.archived);
  const ok = query.ok ? (OK_MESSAGE[query.ok] ?? null) : null;
  const error = typeof query.error === "string" ? query.error.slice(0, 200) : null;
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader
        active="fields"
        description="Questions added to the review form for real ships. Required ones must be answered to approve; every answer is kept on the review with the label it had then."
        readOnlyNote={false}
      />
      {(error || ok) && (
        <div role={error ? "alert" : "status"}>
          <Flash error={error} ok={ok} />
        </div>
      )}
      <Card padding="flush">
        <CardHeader title="On the review form" icon="checkbox" count={live.length} />
        {live.length === 0 ? (
          <EmptyState title="No review fields yet" icon="checkmark">Reviewers see only the standard form.</EmptyState>
        ) : (
          <ul>{live.map((field, index) => <FieldRow key={field.id} field={field} first={index === 0} last={index === live.length - 1} />)}</ul>
        )}
      </Card>
      {live.length < FIELDS_MAX && (
        <Card>
          <CardHeader title="Add a field" icon="plus" />
          <form action={addReviewField} className="flex flex-col gap-4">
            <FieldInputs />
            <div><ActionButton variant="outline" pendingLabel="Adding...">Add field</ActionButton></div>
          </form>
        </Card>
      )}
      {archived.length > 0 && (
        <Card padding="flush">
          <CardHeader title="Archived" icon="history" count={archived.length} />
          <ul>{archived.map((field) => <FieldRow key={field.id} field={field} first last />)}</ul>
        </Card>
      )}
    </div>
  );
}
