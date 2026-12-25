"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentPropsWithRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { REVIEW_MACROS, MAX_REVIEW_NOTE_LENGTH, expandMacro, hasUnfilledMacroPlaceholder, showReviewMacroPrompt, type CustomReviewMacro } from "@/reviewer-dash/lib/reviewMacros";
import { dismissReviewerMacroPrompt } from "@/reviewer-dash/app/actions";
import { reviewProject, applySubmissionEdits, saveReviewDraft, claimForReview, endReviewClaim, sendVerdictOnLeave } from "@/reviewer-dash/app/actions";
import { redirectErrorMessage, redirectTarget } from "@/reviewer-dash/lib/redirectTarget";
import { implicitSubmitKey } from "@/reviewer-dash/lib/reviewKeys";
import { mayShowBan } from "@/reviewer-dash/lib/reviewGates";
import { isRealReviewId } from "@/reviewer-dash/lib/reviewerSamples";
import { settleLeftVerdict } from "@/reviewer-dash/lib/verdictLeave";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { announceVerdict } from "@/reviewer-dash/app/_ui/VerdictNotice";
import {
  CHANGE_REASONS,
  CHANGE_REASON_LABELS,
  ORE_PER_HOUR,
  QUALITY_DIMENSIONS,
  TRACK_XP_PER_HOUR,
  USD_PER_TEN_ORE,
  creditFor,
  type ChangeReason,
} from "@/lib/platform/review";
import { TECHNICAL_FEATURES_MIN } from "@/reviewer-dash/lib/auditNote";
import { ActionButton, Badge, Button, ButtonLink, Callout, Checkbox, Details, Field, buttonClass, formatDateTime, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { ANSWER_MAX, FIELD_PREFIX, type ReviewField } from "@/lib/platform/review-fields";
import { TextareaExpand } from "@/reviewer-dash/app/_ui/TextareaExpand";
import { ReviewVerdictBar, UNDO_SECONDS } from "./ReviewVerdictBar";
import "@/reviewer-dash/app/_ui/review-form.css";
import { actionErrorMessage, isStaleDeployError } from "@/reviewer-dash/app/_ui/actionError";
import { round1 } from "@/reviewer-dash/lib/hours";
import { clearReviewCheer, markReviewCheer } from "@/reviewer-dash/app/_ui/cheerFlag";

// One person on a team ship, for per-person deflation: their hours this cycle as the journals keep them now.
export interface PersonHours {
  personId: string;
  name: string;
  hours: number;
}

type Draft = Record<string, string | number>;

const STEP_ERROR_ID = "review-verdict-error";

// Friendly names for the browser's own validation messages, see onVerdictSelect.
const FIELD_LABEL: Record<string, string> = {
  approvedHours: "Hours to credit",
  technicalFeatures: "Technical features",
  deflationReason: "Why lower the hours?",
  ageJustification: "Age justification",
  notes: "Additional notes",
  note: "Note to the builder",
};

function fieldLabel(name: string): string {
  if (name.startsWith("collabHours_")) return "Collaborator hours";
  return FIELD_LABEL[name] ?? name;
}

// The kit's Textarea drops refs; the audit fields need them for the draft restore.
function AuditTextarea(props: ComponentPropsWithRef<"textarea">) {
  return (
    <span className="hc-textarea-wrap">
      <textarea className="hc-textarea" {...props} />
      <TextareaExpand />
    </span>
  );
}

// "local": a real ship keeps no shared draft, so the only copy is this browser's.
type ServerSave = "idle" | "saving" | "saved" | "local" | "error" | "stale";

const SAVE_LABELS: Record<ServerSave, string> = {
  idle: "Autosaves as you type",
  saving: "Saving draft…",
  saved: "Draft saved",
  local: "Draft kept in this browser",
  error: "Draft kept in this browser only",
  stale: "Draft kept in this browser only",
};

function saveTone(save: ServerSave): "danger" | "success" | undefined {
  if (save === "error" || save === "stale") return "danger";
  return save === "saved" ? "success" : undefined;
}

/** The hint beside the hours field: what was already deflated in journals and on this form. */
function hoursHint(journalDeflatedHours: number, deflatedNow: number): string {
  const parts = [
    journalDeflatedHours > 0 ? `${journalDeflatedHours}h deflated in journals` : null,
    deflatedNow > 0 ? `${deflatedNow}h deflated not in journals` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Decrease only";
}

/** Hours typed by a reviewer, held between 0 and what can be credited and rounded to tenths. */
function clampHours(input: string | number, max: number): number {
  return round1(Math.min(max, Math.max(0, Number(input) || 0)));
}

/** Blank text boxes in a local draft must not hide text the server draft has (such as technical features another reviewer already wrote). */
function fillBlanksFromServer(draft: Draft, server: Draft | null | undefined): void {
  for (const [k, v] of Object.entries(server ?? {})) {
    const mine = draft[k];
    if (typeof v === "string" && v.trim() !== "" && typeof mine === "string" && mine.trim() === "") draft[k] = v;
  }
}

type Verdict = { verdict: string; value: (name: string) => string; checked: (name: string) => boolean };

/** The first field the verdict still needs, going down the form as it is laid out, or null when nothing is missing. */
export function firstMissingField({
  verdict,
  value,
  checked,
  needsDeflationReason,
  ageFlag,
  reviewFields,
}: Verdict & { needsDeflationReason: boolean; ageFlag: boolean; reviewFields: ReviewField[] }): { name: string; message: string } | null {
  const empty = (name: string) => !value(name).trim();
  // Every verdict needs the note. The rest only matters to an approval: hours are only credited then.
  if (empty("note")) return { name: "note", message: "Write a note to the builder before deciding." };
  if (verdict !== "approved") return null;
  for (const field of reviewFields.filter((f) => f.required)) {
    const name = `${FIELD_PREFIX}${field.id}`;
    if (field.kind === "checkbox" ? !checked(name) : empty(name))
      return { name, message: field.kind === "checkbox" ? `Tick "${field.label}" to approve.` : `Answer "${field.label}" to approve.` };
  }
  if (value("technicalFeatures").trim().length < TECHNICAL_FEATURES_MIN)
    return { name: "technicalFeatures", message: `Technical features needs at least ${TECHNICAL_FEATURES_MIN} characters.` };
  if (needsDeflationReason && empty("deflationReason")) return { name: "deflationReason", message: "Say why you're lowering the hours before deciding." };
  if (ageFlag && empty("ageJustification")) return { name: "ageJustification", message: "Age justification is required before deciding." };
  if (empty("notes")) return { name: "notes", message: "Additional notes is required before approving." };
  return null;
}

function PayoutRow({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={strong ? "font-bold" : "hc-muted"}>{label}</span>
      <span className={strong ? "font-bold" : ""}>{value}</span>
    </div>
  );
}

/**
 * The ship's one track plus what the credited hours become, worked out live so a reviewer never has to do the arithmetic. A
 * project has exactly one track (picked by the builder, locked on submit): all Track XP goes to it, so there is nothing to
 * set here. The rates come from lib/platform/review.ts (ORE_PER_HOUR, USD_PER_TEN_ORE, TRACK_XP_PER_HOUR).
 */
function TrackAndCredit({ hours, track }: { hours: number; track: string }) {
  const credit = creditFor(hours * 60);
  return (
    <div className="hc-panel flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="hc-label">Track</span>
        <Badge tone="info">{track}</Badge>
      </div>
      <p className="hc-caption text-xs">
        Track: {track}. All Track XP from this ship goes to this track. If the work does not fit it, request changes with the
        reason Does not fit the track.
      </p>
      <Details
        summary={
          <span className="tabular-nums">
            Credit: {credit.ore.toLocaleString()} Ore · ${credit.usd.toFixed(2)} · {round1(hours * TRACK_XP_PER_HOUR).toLocaleString()} Track XP
          </span>
        }
      >
        <div className="flex flex-col gap-1 text-sm tabular-nums">
          <PayoutRow label={`This ship · ${hours}h × ${ORE_PER_HOUR} Ore/h`} value={`${credit.ore.toLocaleString()} Ore`} />
          <PayoutRow label={`Worth (ten Ore = $${USD_PER_TEN_ORE.toFixed(2)})`} value={`$${credit.usd.toFixed(2)}`} />
          <PayoutRow
            label={`Track XP · ${hours}h × ${TRACK_XP_PER_HOUR} per hour`}
            value={`${round1(hours * TRACK_XP_PER_HOUR).toLocaleString()} to ${track}`}
          />
        </div>
        <p className="hc-caption text-xs">
          Credit is for approved hours only. Pending hours are not counted, and nothing here is credited until a final verdict.
        </p>
      </Details>
    </div>
  );
}

function InlineNumber({
  label,
  hint,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-wrap items-center justify-between gap-3">
      <span className="hc-label">
        {label}
        {hint && <span className="hc-label-hint">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

// Per-person deflation on a team ship (lib/platform/review-actions.ts personCaps): lowering one person's hours cuts their journal
// entries only, so their teammates keep what they earned.
// One of the owners' review questions. Required ones are checked before an approve only, so no input is marked required here:
// sending a ship back never needs them.
function ReviewFieldInput({ field, onChange }: { field: ReviewField; onChange: () => void }) {
  const name = `${FIELD_PREFIX}${field.id}`;
  const label = field.required ? `${field.label} (required to approve)` : field.label;
  if (field.kind === "checkbox") {
    return (
      <div className="flex flex-col gap-1">
        <Checkbox name={name} value="1" label={label} onChange={onChange} />
        {field.help && <span className="hc-label-hint">{field.help}</span>}
      </div>
    );
  }
  return (
    <Field label={label} hint={field.help || undefined}>
      {field.kind === "select" ? (
        <NativeSelect name={name} defaultValue="" onChange={onChange}>
          <option value="">Choose…</option>
          {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
        </NativeSelect>
      ) : field.kind === "number" ? (
        <Input name={name} type="number" step="any" onChange={onChange} className="w-40" />
      ) : (
        <Textarea name={name} rows={2} maxLength={ANSWER_MAX} onChange={onChange} />
      )}
    </Field>
  );
}

const NOTE_HINT_ID = "review-note-hint";

function PersonHoursInput({ person, onCut }: { person: PersonHours; onCut: (cutHours: number) => void }) {
  const [value, setValue] = useState(String(person.hours));
  return (
    <InlineNumber label={`${person.name}'s hours to credit`} hint={`At most ${person.hours}h, their journal time this ship`}>
      <Input
        name={`personHours:${person.personId}`}
        type="number"
        step="0.1"
        min="0"
        max={person.hours}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          const kept = Math.min(person.hours, Math.max(0, Math.round((Number(value) || 0) * 10) / 10));
          setValue(String(kept));
          onCut(round1(person.hours - kept));
        }}
        className="w-28"
      />
    </InlineNumber>
  );
}

// Title/image/links/description edits. Applies on its own, independent of the
// verdict form below.
function EditSubmission({
  projectId,
  repoUrl,
  demoUrl,
  currentName,
  currentDescription,
  currentImageUrl,
}: {
  projectId: number;
  repoUrl: string | null;
  demoUrl: string | null;
  currentName?: string;
  currentDescription?: string | null;
  currentImageUrl?: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // A real ship has no project image to replace, and its description is shorter (lib/platform/projects.ts).
  const real = projectId >= 100_000;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    setResult(null);
    startTransition(async () => {
      try {
        await applySubmissionEdits(fd);
        if (fileRef.current) fileRef.current.value = "";
        setResult({ ok: true, text: "Saved. The project is updated everywhere." });
      } catch (err) {
        setResult({ ok: false, text: actionErrorMessage(err, "apply these edits") });
      }
    });
  };

  return (
    <Details summary={real ? "Edit submission: title, repo and demo links, description" : "Edit submission: title, image, repo and demo links, description"}>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <p className="hc-caption text-xs">
          Applies immediately and updates the project everywhere: the builder&apos;s own page and the next reviewer who
          opens this. Independent of your verdict below.
        </p>
        <input type="hidden" name="projectId" value={projectId} />
        <Field label="Title">
          <Input name="editedName" defaultValue={currentName ?? ""} maxLength={200} />
        </Field>
        {!real && (
          <Field label="Replace image" hint="Optional. Leave empty to keep the current one.">
            {currentImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentImageUrl}
                alt=""
                className="h-20 w-auto self-start rounded border border-[var(--border)] object-cover"
              />
            )}
            <input
              ref={fileRef}
              name="editedImage"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hc-file"
            />
          </Field>
        )}
        <Field label="Repo URL">
          <Input name="editedRepoUrl" defaultValue={repoUrl ?? ""} placeholder="https://github.com/…" />
        </Field>
        <Field label="Demo URL">
          <Input name="editedDemoUrl" defaultValue={demoUrl ?? ""} placeholder="https://…" />
        </Field>
        <Field label="Description">
          <Textarea name="editedDescription" defaultValue={currentDescription ?? ""} maxLength={real ? 500 : 5000} rows={4} />
        </Field>
        {result && (
          <Callout tone={result.ok ? "success" : "danger"} icon={result.ok ? "checkmark" : "important"}>
            {result.text}
          </Callout>
        )}
        <div>
          <Button type="submit" variant="outline" disabled={pending}>
            {pending ? "Applying…" : "Apply changes"}
          </Button>
        </div>
      </form>
    </Details>
  );
}

export function ReviewForm({
  projectId,
  repoUrl,
  demoUrl,
  claimedHours,
  defaultHours,
  journalDeflatedHours = 0,
  secondPass = false,
  proposedBan = false,
  track,
  kind = "software",
  ageFlag = false,
  team = [],
  reviewFields = [],
  firstPass,
  currentName,
  currentDescription,
  currentImageUrl,
  isSuper = false,
  canEditSubmission = false,
  canEditFields = true,
  defaultRevealName = true,
  defaultNotifyOnResubmit = false,
  initialReviewMacros = [],
  initialMacroPromptDismissed = false,
  serverDraft,
  claimed = false,
}: {
  projectId: number;
  /** This reviewer holds a live claim on the ship (from the server). False until their first edit takes it. */
  claimed?: boolean;
  repoUrl: string | null;
  demoUrl: string | null;
  claimedHours: number;
  defaultHours?: number;
  /** Hours the credited total already lost to per-journal-entry deflation
   * (Journals tab / setJournalHours), shown apart from what this form lowers. */
  journalDeflatedHours?: number;
  secondPass?: boolean;
  /** The verdict decides a proposed ban. */
  proposedBan?: boolean;
  /** The project's one track (Tools, Systems, Compute or Hardware). All Track XP from this ship goes to it. */
  track: string;
  /** Hardware ships are reviewed with Lapse recordings and the bill of materials. */
  kind?: "software" | "hardware";
  ageFlag?: boolean;
  /** A real team ship's people, for per-person deflation; empty on a solo or sample ship. */
  team?: PersonHours[];
  /** The owners' extra questions for this ship (Review settings, Review fields). Real ships only. */
  reviewFields?: ReviewField[];
  /** The first pass's own audit note + builder note, so the final reviewer
   * starts from what was already written instead of a blank form. */
  firstPass?: {
    technicalFeatures: string;
    deflationReason: string;
    ageJustification: string;
    notes: string;
    note: string;
  };
  currentName?: string;
  currentDescription?: string | null;
  currentImageUrl?: string | null;
  /** Owner: gates the owner-only parts of the form. */
  isSuper?: boolean;
  /** Whether the viewer may edit the submission's details at any review stage. */
  canEditSubmission?: boolean;
  // False on a real ship: its name, links and description stay the builder's, so the desk offers no edit form.
  canEditFields?: boolean;
  /** Default for the "Show my name to the builder" checkbox. */
  defaultRevealName?: boolean;
  /** Default for the "Notify on resubmit" checkbox. */
  defaultNotifyOnResubmit?: boolean;
  /** Personal text macros saved on this reviewer\'s account. */
  initialReviewMacros?: CustomReviewMacro[];
  initialMacroPromptDismissed?: boolean;
  /** The shared server-side draft (saveReviewDraft). Used only when this
   * browser has no local draft of its own to restore. */
  serverDraft?: {
    draft: Draft | null;
    by: string;
    at: string | null;
  };
}) {
  const [customMacros] = useState<CustomReviewMacro[]>(initialReviewMacros);
  const [macroPromptDismissed, setMacroPromptDismissed] = useState(initialMacroPromptDismissed);
  const [macroPromptSaving, setMacroPromptSaving] = useState(false);
  const [macroPromptError, setMacroPromptError] = useState(false);
  const dismissMacroInvite = async () => {
    setMacroPromptSaving(true);
    setMacroPromptError(false);
    try {
      const result = await dismissReviewerMacroPrompt();
      if (result.ok) setMacroPromptDismissed(true);
      else setMacroPromptError(true);
    } catch {
      setMacroPromptError(true);
    } finally {
      setMacroPromptSaving(false);
    }
  };
  const formRef = useRef<HTMLFormElement>(null);
  const repoOpened = useRef<HTMLInputElement>(null);
  const demoOpened = useRef<HTMLInputElement>(null);
  const repoSeconds = useRef<HTMLInputElement>(null);
  const demoSeconds = useRef<HTMLInputElement>(null);
  const totalSeconds = useRef<HTMLInputElement>(null);
  const away = useRef<{ kind: "repo" | "demo"; at: number } | null>(null);
  // Review time only counts while this tab is the one the reviewer is looking
  // at: visible AND the window focused (alt-tabbing to another app keeps the
  // tab "visible"). activeMs sums finished stretches; visibleSince is when the
  // current one started (null while away).
  const activeMs = useRef(0);
  const visibleSince = useRef<number | null>(null);
  const isActiveNow = () =>
    typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus();
  const submittedRef = useRef(false);

  // The default can come from an earlier reviewer (first or second-pass pass), so
  // it may predate a journal deflation that has since lowered claimedHours. Never
  // start above what can actually be credited (the input's own max).
  const baseHours = round1(Math.min(defaultHours ?? claimedHours, claimedHours));
  const [hours, setHours] = useState(baseHours);
  const [hoursInput, setHoursInput] = useState(String(baseHours));
  // Why changes were asked for (a CHANGE_REASONS code). "track" tells the builder they may change the track.
  const [changeReason, setChangeReason] = useState<ChangeReason | "">("");
  const deflated = hours < claimedHours;
  // claimedHours is already post-journal-deflation (payoutHours on the page),
  // so a journal-only deflation would leave `deflated` false and skip the
  // required reason. Count journal-level deflation too, and show the true
  // pre-journal total in the label.
  // Per-person cuts on a team ship, in hours, by person: any cut needs the deflation reason too.
  const [teamCuts, setTeamCuts] = useState<Record<string, number>>({});
  // Keyed by the person and their journal hours: a journal cut changes the hours without remounting the form, so the input starts
  // again from the new figure and a cut typed against the old one no longer counts.
  const cutKey = (person: PersonHours) => `${person.personId}:${person.hours}`;
  const teamCut = round1(team.reduce((sum, person) => sum + (teamCuts[cutKey(person)] ?? 0), 0));
  const needsDeflationReason = deflated || journalDeflatedHours > 0 || teamCut > 0;
  const rawClaimedHours = round1(claimedHours + journalDeflatedHours);

  // Deflating a journal entry revalidates this page without remounting, so
  // `hours` (seeded once from baseHours) would go stale. Re-sync whenever
  // baseHours changes, unless the reviewer already typed their own value.
  const hoursEditedRef = useRef(false);
  useEffect(() => {
    if (!hoursEditedRef.current) {
      setHours(baseHours);
      setHoursInput(String(baseHours));
    }
  }, [baseHours]);

  // The audit note is the one hard-to-redo part of a review, so it autosaves
  // to localStorage (this browser) and, debounced, to the project itself (any
  // reviewer, any device). The local copy is only cleared once a submit
  // actually navigated away, see the unmount effect below.
  const draftKey = `loadout-review-draft-${projectId}`;
  const technicalFeaturesRef = useRef<HTMLTextAreaElement>(null);
  const deflationReasonRef = useRef<HTMLTextAreaElement>(null);
  const ageJustificationRef = useRef<HTMLTextAreaElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const pendingDraft = useRef<Draft | null>(null);
  const [draftSource, setDraftSource] = useState<"local" | "server" | "firstPass" | null>(null);
  const [featuresLen, setFeaturesLen] = useState(0);
  const [serverSave, setServerSave] = useState<ServerSave>("idle");
  const staleDeploy = useRef(false);

  // ---- The claim ----
  // Opening a ship never reserves it. The ship is claimed the first time this reviewer edits something, presses a verdict or
  // uses a shortcut that needs it, through claimForReview (the same gates as the old Start reviewing button). One request at a
  // time: a second edit while it runs waits for the same answer, and a ship the reviewer already holds is not claimed again.
  const router = useRouter();
  type ClaimUi = { state: "idle" | "claiming" | "claimed" } | { state: "refused"; message: string };
  const [claim, setClaim] = useState<ClaimUi>({ state: claimed ? "claimed" : "idle" });
  const claimedRef = useRef(claimed);
  const claimRefused = useRef(false);
  const claimRequest = useRef<Promise<boolean> | null>(null);
  // The server's view wins: a claim that ran out (or was released after the tab sat unattended) is no longer held.
  useEffect(() => {
    claimedRef.current = claimed;
    if (claimed) setClaim({ state: "claimed" });
    else setClaim((c) => (c.state === "claimed" ? { state: "idle" } : c));
  }, [claimed]);

  const ensureClaim = (): Promise<boolean> => {
    if (claimedRef.current) return Promise.resolve(true);
    if (claimRequest.current) return claimRequest.current;
    claimRefused.current = false;
    setClaim({ state: "claiming" });
    const request = claimForReview(projectId)
      .then((result) => {
        if (result.ok) {
          claimedRef.current = true;
          setClaim({ state: "claimed" });
          // The page mounts the heartbeat and the claim notices once the server has the claim.
          router.refresh();
          return true;
        }
        claimRefused.current = true;
        setClaim({ state: "refused", message: result.message });
        return false;
      })
      .catch((err: unknown) => {
        claimRefused.current = true;
        setClaim({ state: "refused", message: actionErrorMessage(err, "claim this ship") });
        return false;
      })
      .finally(() => {
        claimRequest.current = null;
      });
    claimRequest.current = request;
    return request;
  };
  // Any edit takes the claim, once. After a refusal an edit does not ask again (that would repeat the refusal on every key): the
  // reviewer presses Try again.
  const onEdit = () => {
    if (claimedRef.current || claimRefused.current || claimRequest.current) return;
    void ensureClaim();
  };

  const pushServerDraft = (draft: Draft) => {
    // A deploy happened while this tab was open: its action ids no longer
    // exist, so every further save would fail the same way (one per keystroke).
    // Stop trying and ask for a reload instead; the local copy carries over.
    if (staleDeploy.current) return;
    if (isRealReviewId(projectId)) {
      setServerSave("local");
      return;
    }
    // Notes of a ship this reviewer does not hold stay in this browser only: they must not overwrite the draft of whoever does.
    if (claimRefused.current || !claimedRef.current) return;
    setServerSave("saving");
    saveReviewDraft(projectId, draft)
      .then(() => setServerSave("saved"))
      // Best-effort: the localStorage copy is unaffected either way.
      .catch((e: unknown) => {
        const stale = isStaleDeployError(e);
        staleDeploy.current = stale;
        setServerSave(stale ? "stale" : "error");
      });
  };

  useEffect(() => {
    let draft: Draft | null = null;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) draft = JSON.parse(raw);
    } catch {
      draft = null;
    }
    if (draft) {
      // A local copy is saved on any edit (hours, notes...), so it can hold a
      // blank text box; see fillBlanksFromServer.
      fillBlanksFromServer(draft, serverDraft?.draft);
      setDraftSource("local");
      // Push it to the server right away, so a restored draft the reviewer
      // never edits again still reaches whoever does the real pass.
      pushServerDraft(draft);
    } else if (serverDraft?.draft) {
      // Someone else (or this reviewer on another device) already started.
      draft = { ...serverDraft.draft };
      setDraftSource("server");
    } else if (firstPass) {
      // Start from what the first reviewer wrote. Still fully editable.
      draft = { ...firstPass };
      setDraftSource("firstPass");
    }
    if (!draft) return;
    if (typeof draft.technicalFeatures === "string" && technicalFeaturesRef.current) {
      technicalFeaturesRef.current.value = draft.technicalFeatures;
      setFeaturesLen(draft.technicalFeatures.trim().length);
    }
    if (typeof draft.ageJustification === "string" && ageJustificationRef.current)
      ageJustificationRef.current.value = draft.ageJustification;
    if (typeof draft.notes === "string" && notesRef.current) notesRef.current.value = draft.notes;
    if (typeof draft.note === "string" && noteRef.current) noteRef.current.value = draft.note;
    // The deflation reason box only renders once `deflated` is true, which
    // depends on the hours this draft is about to set, so fill it in later.
    pendingDraft.current = draft;
    // A saved `hours` is only trustworthy if the server baseline it was
    // measured against hasn't moved (a journal deflation since then would be
    // silently undone otherwise).
    if (typeof draft.hours === "number" && draft.baseHours === baseHours) {
      hoursEditedRef.current = true;
      setHours(draft.hours);
      setHoursInput(String(draft.hours));
    }
    if (typeof draft.changeReason === "string" && (CHANGE_REASONS as readonly string[]).includes(draft.changeReason)) setChangeReason(draft.changeReason as ChangeReason);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const draft = pendingDraft.current;
    if (!draft) return;
    if (typeof draft.deflationReason === "string" && deflationReasonRef.current) {
      deflationReasonRef.current.value = draft.deflationReason;
      pendingDraft.current = null;
    }
  }, [needsDeflationReason]);

  // Callers that just called setHours pass the new value, since
  // state hasn't updated yet inside the same handler.
  const serverDraftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveDraft = (overrides?: { hours?: number; changeReason?: string }) => {
    onEdit();
    const snapshot = {
      hours: overrides?.hours ?? hours,
      baseHours,
      changeReason: overrides?.changeReason ?? changeReason,
      technicalFeatures: technicalFeaturesRef.current?.value ?? "",
      deflationReason: deflationReasonRef.current?.value ?? "",
      ageJustification: ageJustificationRef.current?.value ?? "",
      notes: notesRef.current?.value ?? "",
      note: noteRef.current?.value ?? "",
    };
    try {
      localStorage.setItem(draftKey, JSON.stringify(snapshot));
    } catch {
      // Storage full or blocked: the review still works, it just can't be recovered.
    }
    // Debounced so a fast typist doesn't fire a server write per keystroke.
    if (serverDraftTimer.current) clearTimeout(serverDraftTimer.current);
    serverDraftTimer.current = setTimeout(() => pushServerDraft(snapshot), 1000);
  };

  const clearDraft = () => {
    if (serverDraftTimer.current) clearTimeout(serverDraftTimer.current);
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
  };

  // Submission, audit notes and verdict all sit on one scrolling form, so
  // nothing has to be opened or clicked through before judging.
  const [stepError, setStepError] = useState("");
  // Focus target for errors that are not about one field (a failed or bounced submit).
  const errorRef = useRef<HTMLDivElement>(null);
  const verdictRowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Fresh accumulator per mount: a remount without a page load would
    // otherwise inherit a stale total.
    activeMs.current = 0;
    visibleSince.current = isActiveNow() ? Date.now() : null;
    const trackActiveTime = () => {
      const activeNow = isActiveNow();
      if (activeNow && visibleSince.current === null) {
        visibleSince.current = Date.now();
      } else if (!activeNow && visibleSince.current !== null) {
        activeMs.current += Date.now() - visibleSince.current;
        visibleSince.current = null;
      }
    };
    const settle = () => {
      const a = away.current;
      if (!a || document.visibilityState !== "visible") return;
      away.current = null;
      const el = a.kind === "repo" ? repoSeconds.current : demoSeconds.current;
      if (el) el.value = String(Math.round(Number(el.value || 0) + (Date.now() - a.at) / 1000));
    };
    window.addEventListener("focus", settle);
    document.addEventListener("visibilitychange", settle);
    window.addEventListener("focus", trackActiveTime);
    window.addEventListener("blur", trackActiveTime);
    document.addEventListener("visibilitychange", trackActiveTime);
    return () => {
      window.removeEventListener("focus", settle);
      document.removeEventListener("visibilitychange", settle);
      window.removeEventListener("focus", trackActiveTime);
      window.removeEventListener("blur", trackActiveTime);
      document.removeEventListener("visibilitychange", trackActiveTime);
    };
  }, []);

  // Clear the local draft only when a submit actually navigated somewhere
  // else. A request that dies mid-flight (a redeploy) can still force a reload
  // of this same URL, which unmounts with submittedRef set; comparing the
  // pathname keeps the draft in that case.
  const mountedPathname = useRef<string | null>(null);
  const mounted = useRef(false);
  // The verdict waiting out its Undo window, captured at click time.
  const pendingFd = useRef<FormData | null>(null);
  useEffect(() => {
    mounted.current = true;
    mountedPathname.current = window.location.pathname;
    return () => {
      mounted.current = false;
      const waiting = pendingFd.current;
      if (waiting) {
        // Leaving the screen inside the Undo window sends the verdict: only Undo cancels it (lib/verdictLeave.ts).
        pendingFd.current = null;
        void settleLeftVerdict({
          shipId: projectId,
          openedAt: mountedPathname.current ?? "",
          now: window.location.pathname,
          claim: claimedRef.current ? Promise.resolve(true) : (claimRequest.current ?? Promise.resolve(false)),
          send: () => sendVerdictOnLeave(waiting),
        })
          .catch((err: unknown) => ({ ok: false, shipId: projectId, message: actionErrorMessage(err, "send your verdict") }))
          .then((notice) => {
            if (notice.ok) clearDraft();
            announceVerdict(notice);
          });
        return;
      }
      if (submittedRef.current && window.location.pathname !== mountedPathname.current) clearDraft();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markOpen = (kind: "repo" | "demo") => {
    const el = kind === "repo" ? repoOpened.current : demoOpened.current;
    if (el) el.value = "1";
    away.current = { kind, at: Date.now() };
  };

  // The repo/demo links live in the owner card on the review page (outside
  // this form), tagged with data-review-link, so listen for their clicks here
  // to keep recording whether and how long the reviewer opened them. auxclick
  // catches middle-click, which opens a new tab without firing click.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.type === "auxclick" && e.button !== 1) return;
      const kind = (e.target as Element | null)?.closest("[data-review-link]")?.getAttribute("data-review-link");
      if (kind === "repo" || kind === "demo") markOpen(kind);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("auxclick", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("auxclick", onClick);
    };
  }, []);

  // Technical features / additional notes are only required for approve
  // (reviewProject relaxes them for needs_changes and ban too). The verdict bar is
  // pinned, so the fields can be far above it when it is clicked: this checks
  // everything itself and says what's wrong next to the buttons, instead of a click
  // that does nothing.
  const onVerdictSelect = (verdict: string): boolean => {
    const required = verdict === "approved";
    if (technicalFeaturesRef.current) {
      technicalFeaturesRef.current.required = required;
      if (required) technicalFeaturesRef.current.minLength = TECHNICAL_FEATURES_MIN;
      else technicalFeaturesRef.current.removeAttribute("minlength");
    }
    if (notesRef.current) notesRef.current.required = required;
    if (ageJustificationRef.current) ageJustificationRef.current.required = required && ageFlag;

    // The message is announced (role="alert" below) and focus moves to the field it is about, so a keyboard or screen reader user
    // lands where the problem is instead of on a verdict button far from it.
    const fail = (field: HTMLElement | null | undefined, message: string) => {
      setStepError(message);
      if (field) {
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-describedby", STEP_ERROR_ID);
        field.focus();
      } else {
        errorRef.current?.focus();
      }
      return false;
    };
    for (const el of [
      technicalFeaturesRef.current,
      deflationReasonRef.current,
      ageJustificationRef.current,
      notesRef.current,
      noteRef.current,
    ]) {
      el?.removeAttribute("aria-invalid");
      el?.removeAttribute("aria-describedby");
    }
    if (claim.state === "refused") return fail(null, claim.message);
    if (verdict === "needs_changes" && hasUnfilledMacroPlaceholder(noteRef.current?.value ?? "")) {
      return fail(noteRef.current, "Specify what's missing from the README before requesting changes.");
    }
    const control = (name: string) => formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
    const missing = firstMissingField({
      verdict,
      value: (name) => control(name)?.value ?? "",
      checked: (name) => control(name)?.checked ?? false,
      needsDeflationReason,
      ageFlag,
      reviewFields,
    });
    if (missing) return fail(control(missing.name), missing.message);
    // Anything else the browser would reject (an hours value off the 0.1 step,
    // above the cap, ...): named here, since its own bubble can be scrolled
    // out of view.
    const invalid = formRef.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "input:invalid, textarea:invalid, select:invalid",
    );
    if (invalid) return fail(invalid, `${fieldLabel(invalid.name)}: ${invalid.validationMessage}`);
    setStepError("");
    return true;
  };

  // Submitting through a transition instead of <form action> keeps a failed
  // verdict on this page with a real message (and every typed note intact),
  // instead of the app-wide "Something broke" screen.
  const [pendingVerdict, setPendingVerdict] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [, startSubmit] = useTransition();
  // Move focus to the message when a submit fails, so it is read out and the reviewer is not left on a disabled button.
  useEffect(() => {
    if (submitError) errorRef.current?.focus();
  }, [submitError]);

  // Undo window: a verdict is only sent (and so only announced, credited)
  // UNDO_SECONDS after the click, and Undo within that time cancels
  // it. The FormData is captured at click time and held here until then.
  const [undoLeft, setUndoLeft] = useState<number | null>(null);
  const undoWindowOpen = undoLeft !== null;

  useEffect(() => {
    if (undoLeft === null) return;
    if (undoLeft <= 0) {
      sendVerdict();
      return;
    }
    const t = setTimeout(() => setUndoLeft((n) => (n === null ? null : n - 1)), 1000);
    return () => clearTimeout(t);
    // sendVerdict only reads refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoLeft]);

  // Closing or reloading the tab inside the window would drop the verdict, so the browser asks first. Leaving by an in-app route
  // sends it instead (the unmount effect above).
  useEffect(() => {
    if (!undoWindowOpen) return;
    const warn = (ev: BeforeUnloadEvent) => ev.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [undoWindowOpen]);

  const [undone, setUndone] = useState(false);
  const undoVerdict = () => {
    pendingFd.current = null;
    setUndoLeft(null);
    setPendingVerdict(null);
    setUndone(true);
    // The Undo button is about to unmount: put focus back on the verdict buttons (they re-enable on this render).
    // With another tab open the form is hidden and cannot take focus, so it goes to the open tab instead.
    requestAnimationFrame(() => {
      const button = verdictRowRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      button?.focus();
      if (document.activeElement !== button)
        formRef.current?.closest("[data-review-panel]")?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    });
  };

  // Escape cancels a verdict that is counting down, for a keyboard user who never reaches the Undo button.
  useEffect(() => {
    if (!undoWindowOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
      ev.preventDefault();
      undoVerdict();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [undoWindowOpen]);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pendingVerdict) return;
    if (totalSeconds.current) {
      const finalMs = activeMs.current + (visibleSince.current !== null ? Date.now() - visibleSince.current : 0);
      totalSeconds.current.value = String(Math.round(finalMs / 1000));
    }
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    // Ensure approvedHours in the submitted payload is rounded to tenths
    const roundedHours = clampHours(hoursInput, claimedHours);
    fd.set("approvedHours", String(roundedHours));
    const verdict = String(fd.get("verdict") ?? "");
    setSubmitError("");
    setUndone(false);
    setPendingVerdict(verdict);
    pendingFd.current = fd;
    // The verdict needs the claim. Normally an edit took it long ago; a verdict sent straight from a restored draft takes it here,
    // and the countdown starts only once the server has said yes.
    if (claimedRef.current) setUndoLeft(UNDO_SECONDS);
    else
      void ensureClaim().then((ok) => {
        // Left while claiming: the unmount effect has the verdict now.
        if (!mounted.current) return;
        if (ok) setUndoLeft(UNDO_SECONDS);
        else {
          pendingFd.current = null;
          setPendingVerdict(null);
        }
      });
  };

  const sendVerdict = () => {
    const fd = pendingFd.current;
    if (!fd) return;
    pendingFd.current = null;
    setUndoLeft(null);
    // Only flags the attempt; the unmount effect decides whether to clear the draft.
    submittedRef.current = true;
    if (serverDraftTimer.current) clearTimeout(serverDraftTimer.current);
    // An approval that sticks redirects to the next ship, so the short celebration is shown there (ui/ReviewCheer.tsx).
    if (String(fd.get("verdict") ?? "") === "approved") markReviewCheer();
    startSubmit(async () => {
      try {
        await reviewProject(fd);
        clearReviewCheer();
        // Every verdict that sticks redirects (to the next project, or back
        // here with ?error=), so getting here means the action stopped early.
        setSubmitError(
          "The verdict didn't go through. The project probably changed while you had it open (someone else reviewed it, or it left the review queue). Reload to see where it stands. Your notes are kept in this browser.",
        );
      } catch (err) {
        // A verdict that sticks arrives here too (the redirect to the next ship), so the celebration flag is only dropped for a
        // refusal or a real error.
        if (redirectTarget(err) === null || redirectErrorMessage(err)) clearReviewCheer();
        // A validation failure redirects back to this same page with ?error=,
        // which doesn't remount the form: re-enable it and repeat the message
        // next to the buttons, where the reviewer is looking.
        const bounced = redirectErrorMessage(err);
        // Left the screen while it was being sent: say a refusal from the layout, since this form is gone.
        if (bounced && !mounted.current) announceVerdict({ ok: false, shipId: projectId, message: bounced });
        if (bounced) {
          submittedRef.current = false;
          setPendingVerdict(null);
          setSubmitError(bounced);
          // The 30 minute lock ran out (or was released while the tab sat idle): take it again, so the next press goes through.
          if (/^Start reviewing first/.test(bounced)) {
            claimedRef.current = false;
            setClaim({ state: "idle" });
            void ensureClaim().then((ok) => {
              if (ok) setSubmitError("Your claim on this ship had run out, so it was taken again. Send your verdict again.");
            });
          }
        }
        // Opened before a deploy: nothing was submitted. The reload notice
        // above the form says what to do, so don't repeat it as an error.
        if (isStaleDeployError(err)) {
          staleDeploy.current = true;
          setServerSave("stale");
        } else if (!bounced) {
          setSubmitError(actionErrorMessage(err, "submit this verdict"));
        }
      }
      submittedRef.current = false;
      setPendingVerdict(null);
    });
  };

  const credit = creditFor(hours * 60);
  const creditLine = proposedBan ? (
    <>Overturning returns the ship to Spot check. Nothing is credited yet.</>
  ) : secondPass ? (
    <>
      Approving credits <span className="font-bold">{hours}h</span> · {credit.ore.toLocaleString()} Ore · {round1(hours * TRACK_XP_PER_HOUR).toLocaleString()} Track XP
    </>
  ) : (
    <>
      Proposes <span className="font-bold">{hours}h</span> for the final pass
    </>
  );

  // The claim line sits above the form, outside it (Stop reviewing is its own form).
  const claimRow = (
    <div className="rf-claim" data-state={claim.state} role="status">
      {claim.state === "claimed" ? (
        <>
          <p className="hc-caption text-xs">Review claimed by you · saved notes are retained if you stop.</p>
          <form action={endReviewClaim}>
            <input type="hidden" name="projectId" value={projectId} />
            <ActionButton variant="outline" size="sm" pendingLabel="Releasing...">
              Stop reviewing
            </ActionButton>
          </form>
        </>
      ) : claim.state === "refused" ? (
        <>
          <p className="rf-claim-refused text-sm">
            <span className="font-bold">Can't claim this ship.</span> {claim.message}
          </p>
          <span className="rf-claim-actions">
            <Button type="button" variant="outline" size="sm" onClick={() => void ensureClaim()}>
              Try again
            </Button>
            <Link href="/review" prefetch={false} className={buttonClass("outline", "sm")}>
              Back to the queue
            </Link>
          </span>
        </>
      ) : claim.state === "claiming" ? (
        <p className="hc-caption text-xs">Claiming this ship...</p>
      ) : (
        <>
          <p className="hc-caption text-xs">Not claimed yet. It is reserved for you from your first edit.</p>
          <Link href="/review" prefetch={false} className={buttonClass("outline", "sm")}>
            Leave without claiming
          </Link>
        </>
      )}
    </div>
  );

  return (
    <div className="rf flex flex-col gap-4">
      {claimRow}

      <form
        ref={formRef}
        data-review-form
        onSubmit={onSubmit}
        onInput={onEdit}
        onKeyDown={(e) => {
          if (implicitSubmitKey(e, (e.target as HTMLElement).tagName)) e.preventDefault();
        }}
        className="rf-form"
      >
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="repoOpened" defaultValue="0" ref={repoOpened} />
        <input type="hidden" name="demoOpened" defaultValue="0" ref={demoOpened} />
        <input type="hidden" name="repoSeconds" defaultValue="0" ref={repoSeconds} />
        <input type="hidden" name="demoSeconds" defaultValue="0" ref={demoSeconds} />
        <input type="hidden" name="totalSeconds" defaultValue="0" ref={totalSeconds} />

        {serverSave === "stale" && (
          <Callout tone="warning" icon="history">
            A new version of the dashboard was deployed while this page was open, so nothing can be saved or
            submitted from it. Reload, then submit again: what you have typed is saved in this browser and will still
            be here.
            <div className="mt-2">
              <button type="button" className="hc-btn hc-btn-outline hc-btn-sm" onClick={() => window.location.reload()}>
                Reload now
              </button>
            </div>
          </Callout>
        )}
        <div className="flex flex-col gap-4">
          {/* The note comes first and its guidance follows it, so the box is on screen when the page opens. */}
          <Field label="Note to the builder">
            <AuditTextarea
              name="note"
              aria-describedby={NOTE_HINT_ID}
              data-review-note
              required
              maxLength={MAX_REVIEW_NOTE_LENGTH}
              ref={noteRef}
              onChange={(e) => {
                // Macros (lib/reviewMacros.ts): typing /ai or /track swaps in the canned
                // text. Only after something was typed or pasted, so deleting
                // back down to "/ai" never expands it.
                const input = e.currentTarget;
                if ((e.nativeEvent as InputEvent).inputType?.startsWith("insert")) {
                  const expanded = expandMacro(input.value, input.selectionStart ?? input.value.length, [...REVIEW_MACROS, ...customMacros], { track });
                  if (expanded) {
                    input.value = expanded.value;
                    input.setSelectionRange(expanded.caret, expanded.caret);
                  }
                }
                saveDraft();
              }}
              placeholder={
                "Say what works, what to fix first, and finish with a short motivation like \"Keep it up!\"."
              }
              rows={4}
            />
          </Field>
          <p id={NOTE_HINT_ID} className="hc-label-hint -mt-2">
            Required. Be friendly and specific, and show their work is good. Built-in shortcuts:{" "}
            {REVIEW_MACROS.map((m) => m.trigger).join(", ")}. Your custom shortcuts work here too.
          </p>
          {draftSource === "local" && (
            <Callout tone="warning" icon="history">
              Restored your unsaved notes from last time you had this open.
            </Callout>
          )}
          {draftSource === "server" && (
            <Callout tone="info" icon="history">
              Started from {staffName(serverDraft?.by, "another reviewer")}&apos;s in-progress notes
              {serverDraft?.at ? ` (${formatDateTime(serverDraft.at)})` : ""}. Edit anything before you
              decide. Whatever you type here saves for anyone else who opens this project too.
            </Callout>
          )}
          {draftSource === "firstPass" && (
            <Callout tone="neutral" icon="history">
              Started from the first reviewer&apos;s notes. Edit anything before you decide.
            </Callout>
          )}
          <div className="flex flex-col gap-2">
            <p className="hc-label">
              If you request changes, why?
              <span className="hc-label-hint">Optional. A preset reason for the builder.</span>
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Reason for requesting changes">
              {CHANGE_REASONS.map((code) => (
                <button
                  key={code}
                  type="button"
                  className="hc-btn hc-btn-outline hc-btn-sm"
                  aria-pressed={changeReason === code}
                  data-active={changeReason === code ? true : undefined}
                  onClick={() => {
                    const next = changeReason === code ? "" : code;
                    setChangeReason(next);
                    saveDraft({ changeReason: next });
                  }}
                >
                  {CHANGE_REASON_LABELS[code]}
                </button>
              ))}
            </div>
            <input type="hidden" name="changeReason" value={changeReason} />
            {changeReason === "track" && (
              <p className="hc-caption text-xs">
                The builder&apos;s project page says the work does not fit {track}, and that they may change the project&apos;s track or add more work in {track}
                before shipping again. Type /track in the note to add that message.
              </p>
            )}
          </div>
          <InlineNumber
            label="Hours to credit"
            hint={hoursHint(journalDeflatedHours, deflated ? round1(claimedHours - hours) : 0)}
          >
            <Input
              name="approvedHours"
              type="number"
              step="0.1"
              min="0"
              max={claimedHours}
              value={hoursInput}
              onChange={(e) => {
                const raw = e.target.value;
                setHoursInput(raw);
                hoursEditedRef.current = true;
                const num = Number(raw);
                const val = raw !== "" && Number.isFinite(num) ? Math.min(claimedHours, Math.max(0, num)) : 0;
                setHours(val);
                saveDraft({ hours: val });
              }}
              onBlur={() => {
                const rounded = clampHours(hoursInput, claimedHours);
                setHours(rounded);
                setHoursInput(String(rounded));
                // Tabbing through the field changes nothing, so it saves nothing and takes no claim (viewing never reserves).
                if (rounded !== hours) saveDraft({ hours: rounded });
              }}
              className="w-28"
            />
          </InlineNumber>
          {team.length > 1 && (
            <div className="flex flex-col gap-2">
              <p className="hc-caption text-xs">Lower one person&apos;s hours here to cut only their entries. The ship total above still caps the whole team.</p>
              {team.map((person) => (
                <PersonHoursInput key={cutKey(person)} person={person} onCut={(cut) => setTeamCuts((all) => ({ ...all, [cutKey(person)]: cut }))} />
              ))}
            </div>
          )}
        </div>

        {reviewFields.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-[var(--border)] pt-4">
            <p className="hc-eyebrow">Review questions</p>
            {reviewFields.map((field) => <ReviewFieldInput key={field.id} field={field} onChange={() => saveDraft()} />)}
          </div>
        )}

        <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-4">
          <p className="hc-eyebrow">Audit notes</p>

          <p className="hc-eyebrow">
            Internal audit note, never shown to the builder. Someone who wasn&apos;t involved should reach the same
            conclusion you did.
          </p>
          <Field
            label="Technical features"
            hint={
              <>
                A detailed explanation of what the project is, to show you actually checked it. Use specific technical
                terms (&quot;OAuth app&quot;, not generic words). If you can&apos;t find any, describe in detail what
                it looks like and does. For hardware, name the parts and what the automatic or pasted Lapse recordings show.
              </>
            }
          >
            <AuditTextarea
              name="technicalFeatures"
              ref={technicalFeaturesRef}
              onChange={(e) => {
                setFeaturesLen(e.target.value.trim().length);
                saveDraft();
              }}
              placeholder={
                "Example: The demo is a single-page tool with an action button labeled \"Encode some data\" and a secondary \"Decode an image\". The encoding page has a drag-and-drop box that shows the image's resolution and size, and lets you encode text, an image or a file into it. The repository has a broad README with screenshots and sections (Features, Tech Stack, How to use, Run locally). Written with React.\n\nThen cover the README (is it clear, does it explain how to run locally and how it was made) and the demo (how it is hosted)."
              }
              rows={5}
            />
            <span className="hc-counter" data-done={featuresLen >= TECHNICAL_FEATURES_MIN ? true : undefined}>
              {featuresLen}/{TECHNICAL_FEATURES_MIN}
            </span>
          </Field>
          {needsDeflationReason && (
            <Field
              label={`Why lower the hours? (${rawClaimedHours}h claimed → ${hours}h credited)`}
              hint="A short justification: what made you deflate (suspected AI use, too few proofs such as few commits and no journal) and how much you deflated and approved."
            >
              <AuditTextarea
                name="deflationReason"
                ref={deflationReasonRef}
                onChange={() => saveDraft()}
                placeholder={
                  "Example: The HTML has AI comments like <!-- Open Graph tags -->, the CSS and JS do not and look handwritten. The commits are numerous and consistent but not descriptive (\"added css\" for all of them), so they do not show progress. I deflate 2h from the 10h submitted to approve 8h."
                }
                rows={3}
              />
            </Field>
          )}
          {ageFlag && (
            <Field label="Age justification" hint="LOADOUT is for ages 13 to 18. This builder turned 19 between shipping and this review.">
              <AuditTextarea
                name="ageJustification"
                ref={ageJustificationRef}
                onChange={() => saveDraft()}
                placeholder="Document the builder's age at shipping and now. An owner decides on any age exception."
                rows={3}
              />
            </Field>
          )}
          <Details summary="The four quality dimensions">
            <ul className="flex flex-col gap-1 text-sm">
              {QUALITY_DIMENSIONS.map((d) => (
                <li key={d.name}>
                  <span className="font-bold">{d.name}.</span> {d.ask}
                </li>
              ))}
            </ul>
            <p className="hc-caption mt-2 text-xs">
              One line in the notes for each. They are a way to explain the hours, not four scores, and they set no Ore by themselves.
            </p>
          </Details>
          <Field
            label="Additional notes"
            hint={
              <>
                Required for approval. Show your thinking, one line for each quality dimension (
                {QUALITY_DIMENSIONS.map((d) => d.name).join(", ")}): what you saw and what it means for the hours. Say why you
                didn&apos;t deflate (commit count, whether they are descriptive and show steady progress, journals), and any
                other proof that supports the time.
              </>
            }
          >
            <AuditTextarea
              name="notes"
              ref={notesRef}
              onChange={() => saveDraft()}
              placeholder={
                "Example: Originality: a new approach to the encoder, not a tutorial copy. Technical Depth: the core codec is theirs, 38 descriptive commits show steady progress, like 002793b adding a loading state (22 lines in 6 minutes). Execution: it runs from a clean checkout. Documentation: the README has build steps and an example. The longest gap between commits is 1.2h, which is consistent with the journals, so the 8h stands."
              }
              rows={5}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-4">
          <p className="hc-eyebrow">Submission details</p>
          <p className="hc-caption text-xs">
            Journals are optional. Credit one total for the ship; an entry you did not cut in the Journals tab counts in full.
          </p>
          <TrackAndCredit hours={hours} track={track} />
          {kind === "hardware" && (
            <Callout tone="info" icon="view">
              Hardware ship: check available Lapse recordings against the bill of materials. Recordings can come from linked Hackatime projects or a journal fallback. The parts need quantities and sources, and the
              design files must be in the public source.
            </Callout>
          )}
        </div>

        <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-4">
          <p className="hc-eyebrow">Options</p>
          {showReviewMacroPrompt(customMacros, macroPromptDismissed) && (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--sunken)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold">Want your own review shortcuts?</p>
                  <p className="hc-muted text-xs">Optional: create a personal /macro in Settings. This invitation disappears once you save one or dismiss it.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ButtonLink href="/settings#review" variant="outline" size="sm">Set up macros</ButtonLink>
                  <Button type="button" size="sm" variant="ghost" disabled={macroPromptSaving} onClick={() => { void dismissMacroInvite(); }}>
                    {macroPromptSaving ? "Dismissing..." : "Not now"}
                  </Button>
                </div>
              </div>
              {macroPromptError && <p className="hc-problem mt-2 text-xs" role="alert">Could not dismiss the invitation. Try again.</p>}
            </div>
          )}
          <Checkbox
            name="revealName"
            value="1"
            defaultChecked={defaultRevealName}
            label={'Show my name to the builder in this verdict\'s notification (approved / needs changes). Untick to send it as "the review team" instead.'}
          />
          <Checkbox
            name="notifyOnResubmit"
            value="1"
            defaultChecked={defaultNotifyOnResubmit}
            label="If you request changes: tell me when the builder ships this project again, so I can re-review it while I still remember it."
          />
        </div>

        <ReviewVerdictBar
          secondPass={secondPass}
          overturn={proposedBan}
          canBan={mayShowBan({ isOwner: isSuper }, secondPass)}
          pendingVerdict={pendingVerdict}
          undoLeft={undoLeft}
          undone={undone}
          credit={creditLine}
          saveLabel={SAVE_LABELS[serverSave]}
          saveTone={saveTone(serverSave)}
          error={stepError || submitError}
          errorId={STEP_ERROR_ID}
          errorRef={errorRef}
          blocked={claim.state === "refused"}
          rowRef={verdictRowRef}
          onVerdictSelect={onVerdictSelect}
          onUndo={undoVerdict}
          onSendNow={sendVerdict}
        />
      </form>

      {canEditFields && (secondPass || isSuper || canEditSubmission) && (
        <EditSubmission
          projectId={projectId}
          repoUrl={repoUrl}
          demoUrl={demoUrl}
          currentName={currentName}
          currentDescription={currentDescription}
          currentImageUrl={currentImageUrl}
        />
      )}
    </div>
  );
}
