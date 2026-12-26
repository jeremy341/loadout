import { eraPreviewFor, eraProgress, type EraSummary } from "@/lib/platform/community";
import { listGoals, type GoalRow } from "@/lib/platform/community-data";
import { goalPercent } from "@/lib/platform/community";
import { GOAL_LEVELS_MAX, GOAL_METRICS, GOAL_METRIC_LABELS, GOAL_REWARD_MAX } from "@/lib/platform/community-goals";
import { TRACKS } from "@/lib/platform/progress";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { createCommunityGoal, deleteCommunityGoal, deleteGoalLevel, saveGoalLevel, updateCommunityGoal } from "@/reviewer-dash/app/actions";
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
  NativeSelect,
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
                <Badge tone="neutral">{GOAL_METRIC_LABELS[goal.metric]}</Badge>
                <Badge tone="neutral">{goal.track ?? "All tracks"}</Badge>
              </div>
              <GoalProgress goal={goal} />
              <GoalLevels goal={goal} />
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

function GoalProgress({ goal }: { goal: GoalRow }) {
  const percent = goalPercent(goal.current, goal.target);
  return (
    <div className="mb-3 flex items-center gap-3">
      <div role="progressbar" aria-label={`${goal.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="relative h-2 flex-1 bg-[var(--border)]">
        <span className="block h-full bg-[var(--accent)]" style={{ width: percent + "%" }} />
        {goal.levels.map((level) => (
          <span key={level.id} aria-hidden="true" className="absolute -inset-y-1 -ml-px w-0.5 bg-current" style={{ left: goalPercent(level.threshold, goal.target) + "%" }} />
        ))}
      </div>
      <span className="text-sm font-bold tabular-nums">
        {goal.current} of {goal.target} · {percent}%
      </span>
    </div>
  );
}

// One row per level: its figure, the reward and whether it is reached. The last row adds one.
function GoalLevels({ goal }: { goal: GoalRow }) {
  return (
    <div className="mb-3 flex flex-col gap-2">
      {goal.levels.map((level) => (
        <form key={level.id} action={saveGoalLevel} aria-label={`Level ${level.threshold} of ${goal.key}`} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={goal.id} />
          <input type="hidden" name="levelId" value={level.id} />
          <LevelInputs target={goal.target} level={level} />
          <ActionButton variant="outline" size="sm" pendingLabel="Saving...">Save</ActionButton>
          <ActionButton variant="outline" size="sm" icon="delete" pendingLabel="Removing..." formAction={deleteGoalLevel} confirm={`Remove the level at ${level.threshold}?`}>
            Remove
          </ActionButton>
          <Badge tone="neutral">{goal.current >= level.threshold ? "Reached" : "Not yet"}</Badge>
        </form>
      ))}
      {goal.levels.length < GOAL_LEVELS_MAX ? (
        <form action={saveGoalLevel} aria-label={`Add a level to ${goal.key}`} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={goal.id} />
          <LevelInputs target={goal.target} />
          <ActionButton variant="outline" size="sm" pendingLabel="Adding...">Add level</ActionButton>
        </form>
      ) : null}
    </div>
  );
}

function LevelInputs({ target, level }: { target: number; level?: GoalRow["levels"][number] }) {
  return (
    <>
      <Input className="!w-24" name="threshold" type="number" min={1} max={target} step={1} required aria-label="Level at" placeholder="At" defaultValue={level?.threshold ?? ""} />
      <Input className="!w-72 max-w-full" name="reward" required maxLength={GOAL_REWARD_MAX} aria-label="Reward" placeholder="Reward" defaultValue={level?.reward ?? ""} />
    </>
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Count">
          <NativeSelect name="metric" defaultValue={goal?.metric ?? "manual"}>
            {GOAL_METRICS.map((metric) => (
              <option key={metric} value={metric}>{GOAL_METRIC_LABELS[metric]}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Track">
          <NativeSelect name="track" defaultValue={goal?.track ?? ""}>
            <option value="">All tracks</option>
            {TRACKS.map((track) => (
              <option key={track} value={track}>{track}</option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Count from (optional)">
          <Input name="startsAt" type="date" defaultValue={dayValue(goal?.startsAt ?? null)} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Current (manual count only)">
          <Input name="current" type="number" min={0} step={1} required defaultValue={goal?.current ?? 0} />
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
