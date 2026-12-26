import { eraPreviewFor, eraProgress, type EraSummary } from "@/lib/platform/community";
import { listGoals, type GoalRow } from "@/lib/platform/community-data";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { createCommunityGoal, deleteCommunityGoal, updateCommunityGoal } from "@/reviewer-dash/app/actions";
import {
  ActionButton,
  Badge,
  Card,
  CardHeader,
  Details,
  EmptyState,
  Field,
  Flash,
  Input,
  PageHeader,
  Textarea,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const dayValue = (date: Date | null): string => (date ? date.toISOString().slice(0, 10) : "");

export default async function CommunityGoalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  await requirePage("owner");
  const { error, saved } = await searchParams;
  const [goals, currentEra] = await Promise.all([listGoals(), readCurrentEraPoints()]);
  const sampleState = currentEra ? null : eraPreviewFor();
  const eraState: EraSummary | null = currentEra
    ? {
        name: currentEra.era.name,
        points: currentEra.calculation.totalPoints,
        threshold: currentEra.era.targetPoints,
        ready: currentEra.calculation.readyToAdvance,
        targetProvisional: currentEra.era.targetIsProvisional,
      }
    : sampleState;
  const preview = eraState ? eraProgress(eraState) : null;
  const samplePreview = currentEra === null && sampleState !== null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Community Goals"
        count={goals.length}
        description={
          <>
            These goals appear under Shared goals, so keep personal information out. A key uses lower-case letters, numbers and dashes. The{" "}
            <code>era-threshold</code> goal is not listed there because the Era summary already shows it.
          </>
        }
      />
      <Flash error={error} ok={saved ? "Saved." : null} />

      <Card>
        <CardHeader title="Current Era" icon="trophy" />
        {preview && eraState ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">
                {preview.pointsText} · {preview.percent}%{eraState.targetProvisional ? " · Provisional target" : ""}
              </span>
              <Badge tone="neutral">{preview.statusLabel}</Badge>
            </div>
            <div
              role="progressbar"
              aria-label={preview.current + " Era progress"}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={preview.percent}
              className="h-2 overflow-hidden bg-[var(--border)]"
            >
              <span className="block h-full bg-[var(--accent)]" style={{ width: preview.percent + "%" }} />
            </div>
            <p className="text-sm">{preview.statusText}</p>
            {samplePreview ? <p className="text-xs">Sample preview. These figures are examples, not live community data.</p> : null}
          </div>
        ) : (
          <EmptyState title="No live Era yet" icon="trophy">There is no current Era configured.</EmptyState>
        )}
      </Card>

      <Details summary="New goal" open={Boolean(error) || goals.length === 0}>
        <form action={createCommunityGoal} aria-label="Create community goal" className="flex flex-col gap-3">
          <GoalFields />
          <div>
            <ActionButton variant="outline" pendingLabel="Creating...">Create goal</ActionButton>
          </div>
        </form>
      </Details>

      {goals.length === 0 ? (
        <Card>
          <EmptyState title="No community goals yet" icon="trophy">
            Create a goal when the community has something to work toward together.
          </EmptyState>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {goals.map((goal) => (
            <Card key={goal.id}>
              <CardHeader title={goal.title} icon="trophy" />
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{goal.closedAt ? "Closed" : "Open"}</Badge>
                <code className="text-xs">{goal.key}</code>
                <span className="hc-caption text-sm">
                  {goal.current} of {goal.target}
                </span>
              </div>
              <Details summary="Edit or delete">
              <form action={updateCommunityGoal} aria-label={`Edit goal ${goal.key}`} className="flex flex-col gap-3">
                <input type="hidden" name="id" value={goal.id} />
                <GoalFields goal={goal} />
                <div>
                  <ActionButton variant="outline" pendingLabel="Saving...">Save goal</ActionButton>
                </div>
              </form>
              <form action={deleteCommunityGoal} aria-label={`Delete goal ${goal.key}`} className="mt-4 border-t pt-4" style={{ borderColor: "var(--border)" }}>
                <input type="hidden" name="id" value={goal.id} />
                <ActionButton
                  variant="outline"
                  size="sm"
                  icon="delete"
                  pendingLabel="Deleting..."
                  confirm={`Delete “${goal.title}”? Participants will no longer see it.`}
                >
                  Delete goal
                </ActionButton>
              </form>
              </Details>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function GoalFields({ goal }: { goal?: GoalRow }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Key">
          <Input name="key" required maxLength={50} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" defaultValue={goal?.key ?? ""} />
        </Field>
        <Field label="Title">
          <Input name="title" required maxLength={140} defaultValue={goal?.title ?? ""} />
        </Field>
      </div>
      <Field label="Body">
        <Textarea name="body" required maxLength={10000} rows={3} defaultValue={goal?.body ?? ""} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Current">
          <Input name="current" type="number" min={0} step={1} required defaultValue={goal?.current ?? ""} />
        </Field>
        <Field label="Target">
          <Input name="target" type="number" min={1} step={1} required defaultValue={goal?.target ?? ""} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="End date (optional)">
          <Input name="endsAt" type="date" defaultValue={dayValue(goal?.endsAt ?? null)} />
        </Field>
        <Field label="Met / closed date (optional)">
          <Input name="closedAt" type="date" defaultValue={dayValue(goal?.closedAt ?? null)} />
        </Field>
      </div>
    </>
  );
}
