import { eraPreviewFor, eraProgress, type EraSummary } from "@/lib/platform/community";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { readCurrentEraPoints } from "@/lib/platform/era-points-data";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { listVaultLevels, type VaultLevelRow } from "@/reviewer-dash/lib/db";
import { addVaultLevel, updateVaultLevel, toggleVaultLevel, closeVaultLevel, deleteVaultLevel } from "@/reviewer-dash/app/actions";
import {
  ActionButton,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Flash,
  Input,
  Muted,
  PageHeader,
  Textarea,
  formatDate,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

// Round-trips through parseRewards in app/actions-content.ts: one reward per line.
function rewardsText(level: VaultLevelRow): string {
  return (level.rewards ?? []).map((r) => r.label ?? "").filter(Boolean).join("\n");
}

const REWARDS_HINT = "One per line. Rewards marked proposed in the plan stay labelled proposed.";

export default async function CommunityGoalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  await requirePage("owner");
  if (!reviewerSamplesOn()) return <NotAvailableYet>Community Goals currently reads and edits a sample Era list; a live reader is not available yet.</NotAvailableYet>;
  const productionPreview = process.env.NODE_ENV === "production";
  const { error, saved } = await searchParams;
  const [levels, currentEra] = await Promise.all([listVaultLevels(), readCurrentEraPoints()]);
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
  // The Era in progress: the first active one that has not been closed.
  const openId = levels.find((l) => l.active && !l.unlocked_at)?.id ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Community Goals"
        count={levels.length}
        description="The Era summary reads approved project hours. The settings below apply to a separate sample Era list."
      />
      <DataNote kind="sample">Era settings and progress below are preview data.{productionPreview ? " This production preview is read-only." : " Changes stay in the local sample list."}</DataNote>
      <Flash error={error} ok={saved ? "Saved." : null} />

      <Card>
        <CardHeader title={eraState ? eraState.name + " Era" + (samplePreview ? " preview" : "") : "Current Era"} icon="trophy" />
        {preview && eraState ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">{preview.pointsText} · {preview.percent}%{eraState.targetProvisional ? " · Provisional target" : ""}</span>
              <Badge tone={preview.status === "ready" ? "success" : "info"}>{preview.statusLabel}</Badge>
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
            <Muted className="text-sm">{preview.statusText}</Muted>
            {samplePreview ? <Muted className="text-xs">Sample preview. These figures are examples, not live community data.</Muted> : null}
          </div>
        ) : (
          <EmptyState title="No live Era yet" icon="trophy">There is no current Era configured.</EmptyState>
        )}
      </Card>

      <Card>
        <CardHeader title="Add an Era" icon="plus" />
        <form action={addVaultLevel} className="flex flex-col gap-3">
          <LevelFields disabled={productionPreview} />
          <div>
            <ActionButton disabled={productionPreview} pendingLabel="Adding...">Add Era</ActionButton>
          </div>
        </form>
      </Card>

      <div className="flex flex-col gap-4">
        {levels.map((l) => (
          <Card key={l.id} className={l.active ? "" : "opacity-60"}>
            <form action={updateVaultLevel} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={l.id} />
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">Era {l.level}</Badge>
                <span className="font-bold">{l.title}</span>
                <Badge tone="warning" icon="bolt-circle">
                  {l.energy_required.toLocaleString("en-GB")} approved hours
                </Badge>
                {!l.active && <Badge tone="neutral">hidden</Badge>}
                {l.unlocked_at && <Badge tone="success">closed</Badge>}
                <div className="ml-auto">
                  <ActionButton disabled={productionPreview} variant="outline" size="sm" pendingLabel="Saving...">
                    Save
                  </ActionButton>
                </div>
              </div>
              <LevelFields level={l} disabled={productionPreview} />
              {l.unlocked_at && (
                <Muted className="text-xs">Era closed {formatDate(l.unlocked_at)}. Editing the numbers above does not reopen it.</Muted>
              )}
            </form>
            <div className="mt-4 flex items-center gap-2 border-t pt-4" style={{ borderColor: "var(--border)" }}>
              <form action={toggleVaultLevel}>
                <input type="hidden" name="id" value={l.id} />
                <input type="hidden" name="active" value={l.active ? "0" : "1"} />
                <ActionButton
                  disabled={productionPreview}
                  variant="outline"
                  size="sm"
                  icon={l.active ? "view-hide" : "view"}
                  pendingLabel={l.active ? "Hiding..." : "Showing..."}
                >
                  {l.active ? "Hide" : "Show"}
                </ActionButton>
              </form>
              {l.id === openId && (
                <form action={closeVaultLevel}>
                  <input type="hidden" name="id" value={l.id} />
                  <ActionButton
                    disabled={productionPreview}
                    variant="outline"
                    size="sm"
                    icon="trophy"
                    pendingLabel="Closing..."
                    confirm={`Close "${l.title}" now? This closes the sample Era and moves the sample list to the next active Era.`}
                  >
                    Close Era
                  </ActionButton>
                </form>
              )}
              <form action={deleteVaultLevel}>
                <input type="hidden" name="id" value={l.id} />
                <ActionButton
                  disabled={productionPreview}
                  variant="danger"
                  size="sm"
                  icon="delete"
                  pendingLabel="Deleting..."
                  confirm={`Delete Era ${l.level} "${l.title}"? This can't be undone.`}
                >
                  Delete
                </ActionButton>
              </form>
            </div>
          </Card>
        ))}
        {levels.length === 0 && (
          <Card>
            <EmptyState title="No Eras yet" icon="trophy">
              Add the first Era above.
            </EmptyState>
          </Card>
        )}
      </div>
    </div>
  );
}

// Shared by the add and edit forms; the field names are what the actions read.
function LevelFields({ level: l, disabled = false }: { level?: VaultLevelRow; disabled?: boolean }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="Era #">
          <Input disabled={disabled} name="level" type="number" min={l ? undefined : 1} required={!l} defaultValue={l?.level} placeholder="6" />
        </Field>
        <Field label="Approved hours needed">
          <Input
            disabled={disabled}
            name="energy_required"
            type="number"
            min={l ? undefined : 0}
            required={!l}
            defaultValue={l?.energy_required}
            placeholder="6500"
          />
        </Field>
        <Field label="Name" className="sm:col-span-2">
          <Input disabled={disabled} name="title" required={!l} maxLength={80} defaultValue={l?.title} placeholder="Automation" />
        </Field>
      </div>
      <Field label="Description">
        <Input
          disabled={disabled}
          name="blurb"
          maxLength={400}
          defaultValue={l?.blurb}
          placeholder="What the community is working toward in this Era."
        />
      </Field>
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[1fr_auto]">
        <Field label="Rewards" hint={REWARDS_HINT}>
          <Textarea disabled={disabled} name="rewards" rows={3} defaultValue={l ? rewardsText(l) : undefined} />
        </Field>
        <Field label="Sort position">
          <Input disabled={disabled} name="position" type="number" defaultValue={l?.position} placeholder="6" className="sm:w-28" />
        </Field>
      </div>
    </>
  );
}
