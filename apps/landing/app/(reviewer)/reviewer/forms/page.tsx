import "@/reviewer-dash/app/_ui/stacked-table.css";
import { Suspense, cache } from "react";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listFormSubmissions, listFormConfigs, type FormSubmissionRow } from "@/reviewer-dash/lib/db";
import { slackAvatarsFor, slackHandles } from "@/reviewer-dash/lib/slack";
import {
  decideFormSubmission,
  createFormConfig,
  markFormSubmissionInteresting,
  unmarkFormSubmissionInteresting,
} from "@/reviewer-dash/app/actions";
import { FormEditor } from "./FormEditor";
import {
  ActionButton,
  Avatar,
  Badge,
  Card,
  CardHeader,
  Details,
  EmptyState,
  Field,
  Flash,
  Input,
  Mono,
  Muted,
  PageHeader,
  Table,
  Textarea,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

type Labels = Map<string, string>;

function SubmissionCard({
  s,
  showUnmark,
  questionLabels,
}: {
  s: FormSubmissionRow;
  showUnmark: boolean;
  questionLabels: Labels;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <SlackAvatar slackId={s.slack_id} size={36} />
        <span className="font-bold">{s.name || s.slack_id}</span>
        <Badge tone="neutral" outline>
          {s.form_key}
        </Badge>
        {s.interesting_at && (
          <span title={`Kept by ${s.interesting_by} on ${formatDateTime(s.interesting_at)}`}>
            <Badge tone="warning" icon="star">
              interesting
            </Badge>
          </span>
        )}
        <Muted className="ml-auto text-xs">{formatDateTime(s.created_at)}</Muted>
      </div>
      <div className="mt-4 flex flex-col gap-3 text-sm">
        {Object.entries(s.answers).map(([key, value]) => (
          <div key={key}>
            <div className="hc-eyebrow">{questionLabels.get(key) ?? key}</div>
            <div className="mt-1 break-words whitespace-pre-wrap">{value}</div>
          </div>
        ))}
      </div>
      <form
        action={decideFormSubmission}
        className="mt-4 flex flex-col gap-2 border-t pt-4"
        style={{ borderColor: "var(--border)" }}
      >
        <input type="hidden" name="id" value={s.id} />
        <Textarea name="note" aria-label="Decision note" placeholder="Optional note, kept with the decision (nothing is sent)..." rows={2} />
        <div className="flex flex-wrap gap-2">
          <ActionButton name="decision" value="accepted" size="sm" variant="outline" icon="checkmark" pendingLabel="Accepting...">
            Accept
          </ActionButton>
          <ActionButton name="decision" value="rejected" size="sm" variant="danger" pendingLabel="Rejecting..." confirm="Reject this submission?">
            Reject
          </ActionButton>
        </div>
      </form>
      <div className="mt-3">
        {showUnmark ? (
          <form action={unmarkFormSubmissionInteresting}>
            <input type="hidden" name="id" value={s.id} />
            <ActionButton variant="outline" size="sm" pendingLabel="Moving back...">
              Not interesting anymore
            </ActionButton>
          </form>
        ) : (
          <Details summary="Not ready to decide? Keep it for later">
            <form action={markFormSubmissionInteresting} className="flex flex-col gap-2">
              <input type="hidden" name="id" value={s.id} />
              <Textarea name="note" aria-label="Extra decision note" placeholder="Optional extra note, kept with the decision (nothing is sent)..." rows={2} />
              <div>
                <ActionButton variant="outline" size="sm" icon="star" pendingLabel="Marking...">
                  Mark as interesting
                </ActionButton>
              </div>
            </form>
          </Details>
        )}
      </div>
    </Card>
  );
}

// Decisions on database submissions are saved with their notes. Development sample submissions are kept in memory.
export default async function FormsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePage("owner");
  const { ok, error } = await searchParams;
  const [submissions, configs] = await Promise.all([listFormSubmissions(), listFormConfigs()]);
  // Saved rows hold the staff member's id; show the name.
  const names = await slackHandles([
    ...submissions.flatMap((s) => [s.decided_by, s.interesting_by]),
    ...configs.map((c) => c.updated_by),
  ]);
  const nameOf = (id: string) => names.get(id) ?? id;
  const shownSubmissions = submissions.map((s) => ({ ...s, decided_by: nameOf(s.decided_by), interesting_by: nameOf(s.interesting_by) }));
  // form_key -> {question key -> label}, so an answer's heading shows the
  // actual question asked instead of its internal storage key (e.g.
  // "message"). Falls back to the raw key if a question was since
  // renamed/removed in FormEditor.
  const questionLabelsByForm = new Map(
    configs.map((c) => [c.form_key, new Map(c.questions.map((q) => [q.key, q.label]))]),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Forms"
        description="Decisions and notes on builder submissions are saved. Decisions on development sample submissions reset with the server. Nothing is sent to submitters."
      />

      <Flash error={error} ok={ok} />

      {/* The settings are edited rarely and are long; the submissions below are the daily work. Closed by default, one click to edit. */}
      <Details summary={`Form settings (${configs.length} form${configs.length === 1 ? "" : "s"})`}>
      <section className="flex flex-col gap-3">
        {configs.map((c) => (
          <FormEditor key={c.form_key} config={{ ...c, updated_by: nameOf(c.updated_by) }} />
        ))}
        <Card>
          <CardHeader title="New form" icon="plus" />
          <form action={createFormConfig} className="flex flex-wrap items-end gap-2">
            <Field label="Form key" hint='Used in the URL, e.g. "review" for /form/review.'>
              <Input name="formKey" placeholder="my-form" className="w-56" required pattern="[a-z0-9_-]{1,50}" />
            </Field>
            <ActionButton size="sm" variant="outline" pendingLabel="Creating...">
              Create
            </ActionButton>
          </form>
        </Card>
      </section>
      </Details>

      <Submissions submissions={shownSubmissions} labels={questionLabelsByForm} />
    </div>
  );
}

// Avatars and handles come from a lookup that answers from the handle itself here; the pieces stream in on their own so the cards and
// their note fields render immediately and are never re-rendered.
const avatarOf = cache(async (slackId: string) => (await slackAvatarsFor([slackId])).get(slackId));
const handleOf = cache(async (slackId: string) => (await slackHandles([slackId])).get(slackId));

async function StreamedAvatar({ slackId, size }: { slackId: string; size: number }) {
  return <Avatar src={await avatarOf(slackId)} size={size} />;
}

function SlackAvatar({ slackId, size }: { slackId: string; size: number }) {
  return (
    <Suspense fallback={<Avatar src={null} size={size} />}>
      <StreamedAvatar slackId={slackId} size={size} />
    </Suspense>
  );
}

async function StreamedHandle({ slackId }: { slackId: string }) {
  return <>{(await handleOf(slackId)) ?? slackId}</>;
}

function Submissions({
  submissions,
  labels,
}: {
  submissions: FormSubmissionRow[];
  labels: Map<string, Labels>;
}) {
  const emptyLabels: Labels = new Map();
  const pending = submissions.filter((s) => s.status === "pending" && !s.interesting_at);
  const interesting = submissions.filter((s) => s.status === "pending" && s.interesting_at);
  // Split out from "decided" so accepted applicants have their own place to scan later.
  const accepted = submissions.filter((s) => s.status === "accepted");
  const rejected = submissions.filter((s) => s.status === "rejected");

  return (
    <>
      {interesting.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="hc-eyebrow">{interesting.length} kept for later</h2>
          {interesting.map((s) => (
            <SubmissionCard
              key={s.id}
              s={s}
              showUnmark
              questionLabels={labels.get(s.form_key) ?? emptyLabels}
            />
          ))}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="hc-eyebrow">{pending.length} pending</h2>
        {pending.length === 0 ? (
          <Card>
            <EmptyState title="Nothing pending" />
          </Card>
        ) : (
          pending.map((s) => (
            <SubmissionCard
              key={s.id}
              s={s}
              showUnmark={false}
              questionLabels={labels.get(s.form_key) ?? emptyLabels}
            />
          ))
        )}
      </section>

      {accepted.length > 0 && (
        <Card padding="flush">
          <CardHeader title="Accepted, to follow up later" icon="checkmark" count={accepted.length} />
          <div className="stk">
          <Table headers={["Submitter", "Form", "Decided"]}>
            {accepted.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="flex items-center gap-3">
                    <SlackAvatar slackId={s.slack_id} size={32} />
                    <div className="min-w-0">
                      <div className="font-bold">{s.name || s.slack_id}</div>
                      <div className="text-xs">
                        <Muted>
                          <Mono>
                            <Suspense fallback={s.slack_id}>
                              <StreamedHandle slackId={s.slack_id} />
                            </Suspense>
                          </Mono>
                        </Muted>
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <Badge tone="neutral" outline>
                    {s.form_key}
                  </Badge>
                </td>
                <td className="text-sm">
                  <Muted>
                    by {s.decided_by} · {formatDateTime(s.decided_at)}
                  </Muted>
                </td>
              </tr>
            ))}
          </Table>
          </div>
        </Card>
      )}

      {rejected.length > 0 && (
        <Card padding="flush">
          <CardHeader title="Rejected" icon="view-close" count={rejected.length} />
          <div className="stk">
          <Table headers={["Submitter", "Form", "Decided"]}>
            {rejected.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="flex items-center gap-3">
                    <SlackAvatar slackId={s.slack_id} size={32} />
                    <span className="font-bold">{s.name || s.slack_id}</span>
                  </div>
                </td>
                <td>
                  <Badge tone="neutral" outline>
                    {s.form_key}
                  </Badge>
                </td>
                <td className="text-sm">
                  <Muted>
                    by {s.decided_by} · {formatDateTime(s.decided_at)}
                  </Muted>
                </td>
              </tr>
            ))}
          </Table>
          </div>
        </Card>
      )}
    </>
  );
}
