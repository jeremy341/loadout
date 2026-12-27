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
import { serverIsNewer } from "@/reviewer-dash/lib/draftChoice";
import { aiAfter, creditAfter, cutReason, type Overlap } from "@/reviewer-dash/lib/overlap";
import { BY_HAND, aiReasonByHand, type AiSuggestion, personCredit, teamAiReason } from "@/reviewer-dash/lib/aiSuggestion";
import { REVIEW_MACROS, MAX_REVIEW_NOTE_LENGTH, expandMacro, hasUnfilledMacroPlaceholder, showReviewMacroPrompt, type CustomReviewMacro } from "@/reviewer-dash/lib/reviewMacros";
import { dismissReviewerMacroPrompt } from "@/reviewer-dash/app/actions";
import { reviewProject, applySubmissionEdits, saveReviewDraft, claimForReview, endReviewClaim } from "@/reviewer-dash/app/actions";
import { redirectErrorMessage, redirectTarget } from "@/reviewer-dash/lib/redirectTarget";
import { implicitSubmitKey } from "@/reviewer-dash/lib/reviewKeys";
import { mayShowBan } from "@/reviewer-dash/lib/reviewGates";
import { settleLeftVerdict } from "@/reviewer-dash/lib/verdictLeave";
import { staffName } from "@/reviewer-dash/lib/staffName";
import { announceVerdict, leaveActions } from "@/reviewer-dash/app/_ui/VerdictNotice";
import {
  CHANGE_REASONS,
  CHANGE_REASON_LABELS,
  creditFor,
  type ChangeReason,
} from "@/lib/platform/review";
import { TECHNICAL_FEATURES_MIN } from "@/reviewer-dash/lib/auditNote";
import { ActionButton, Button, ButtonLink, Callout, Checkbox, Details, Field, buttonClass, formatDateTime, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { ANSWER_MAX, FIELD_PREFIX, type ReviewField } from "@/lib/platform/review-fields";
import { TextareaExpand } from "@/reviewer-dash/app/_ui/TextareaExpand";
import { ReviewVerdictBar, UNDO_SECONDS } from "./ReviewVerdictBar";
import "@/reviewer-dash/app/_ui/review-form.css";
import { actionErrorMessage, isStaleDeployError } from "@/reviewer-dash/app/_ui/actionError";
import { hoursAndMinutes, round1 } from "@/reviewer-dash/lib/hours";
import { UPDATE_MIN_HOURS } from "@/lib/platform/review-rules";
import { publishTeamCredit } from "@/reviewer-dash/lib/teamCredit";
import NoteWording, { type ShownFinding } from "./NoteWording";
import { AiCutLine, OverlapLine, TeamHours, personAiOf, personCreditOf, type PersonHours, type PersonValue } from "./TeamHours";
import { clearReviewCheer, markReviewCheer } from "@/reviewer-dash/app/_ui/cheerFlag";

type Draft = Record<string, string | number>;

const STEP_ERROR_ID = "review-verdict-error";

// Friendly names for the browser's own validation messages, see onVerdictSelect.
const FIELD_LABEL: Record<string, string> = {
  approvedHours: "Hours to credit",
  technicalFeatures: "Technical features",
  deflationReason: "Why lower the hours?",
  aiHours: "AI hours",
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
  idle: "",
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
/** Hours typed by a reviewer, held between 0 and what can be credited and rounded to tenths. */
function hoursHint(journalDeflatedHours: number, deflatedNow: number): string {
  const parts = [
    journalDeflatedHours > 0 ? `${journalDeflatedHours}h deflated in journals` : null,
    deflatedNow > 0 ? `${deflatedNow}h deflated not in journals` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Decrease only";
}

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

type Missing = { name: string; message: string };
type Needs = Verdict & { needsDeflationReason: boolean; ageFlag: boolean; reviewFields: ReviewField[] };

/** Every field the verdict still needs, going down the form as it is laid out. */
export function missingFields({ verdict, value, checked, needsDeflationReason, ageFlag, reviewFields }: Needs): Missing[] {
  const empty = (name: string) => !value(name).trim();
  const missing: Missing[] = [];
  const need = (name: string, message: string) => missing.push({ name, message });
  // Every verdict needs the note. The rest only matters to an approval: hours are only credited then.
  const note = () => {
    if (empty("note")) need("note", "Write a note to the builder before deciding.");
  };
  if (verdict !== "approved") {
    note();
    return missing;
  }
  for (const field of reviewFields.filter((f) => f.required)) {
    const name = `${FIELD_PREFIX}${field.id}`;
    if (field.kind === "checkbox" ? !checked(name) : empty(name))
      need(name, field.kind === "checkbox" ? `Tick "${field.label}" to approve.` : `Answer "${field.label}" to approve.`);
  }
  if (value("technicalFeatures").trim().length < TECHNICAL_FEATURES_MIN)
    need("technicalFeatures", `Technical features needs at least ${TECHNICAL_FEATURES_MIN} characters.`);
  if (needsDeflationReason && (empty("deflationReason") || value("deflationReason").endsWith(BY_HAND) || value("deflationReason").endsWith(BY_HAND.trim()))) need("deflationReason", "Say why you're lowering the hours before deciding.");
  if (ageFlag && empty("ageJustification")) need("ageJustification", "Age justification is required before deciding.");
  if (empty("notes")) need("notes", "Additional notes is required before approving.");
  note();
  return missing;
}

/** The first of those, or null when nothing is missing. */
export function firstMissingField(needs: Needs): Missing | null {
  return missingFields(needs)[0] ?? null;
}

/** A field inside a folded block cannot take focus: open the blocks around it. */
function unfold(field: HTMLElement) {
  for (let block = field.closest("details"); block; block = block.parentElement?.closest("details") ?? null) block.open = true;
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

// One of the owners' review questions. Required ones are checked before an approve only, so no input is marked required here:
// sending a ship back never needs them.
function ReviewFieldInput({ field, answer = "", onChange }: { field: ReviewField; answer?: string; onChange: () => void }) {
  const name = `${FIELD_PREFIX}${field.id}`;
  const label = field.required ? `${field.label} (required to approve)` : field.label;
  if (field.kind === "checkbox") {
    return (
      <div className="flex flex-col gap-1">
        <Checkbox name={name} value="1" label={label} defaultChecked={answer === "yes"} onChange={onChange} />
        {field.help && <span className="hc-label-hint">{field.help}</span>}
      </div>
    );
  }
  return (
    <Field label={label} hint={field.help || undefined}>
      {field.kind === "select" ? (
        <NativeSelect name={name} defaultValue={field.options.includes(answer) ? answer : ""} onChange={onChange}>
          <option value="">Choose…</option>
          {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
        </NativeSelect>
      ) : field.kind === "number" ? (
        <Input name={name} type="number" step="any" defaultValue={answer} onChange={onChange} className="w-40" />
      ) : (
        <Textarea name={name} rows={2} maxLength={ANSWER_MAX} defaultValue={answer} onChange={onChange} />
      )}
    </Field>
  );
}

const NOTE_HINT_ID = "review-note-hint";
const REASON_HELP_ID = "review-reason-help";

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
  claimedMinutes,
  defaultHours,
  journalDeflatedHours = 0,
  secondPass = false,
  proposedBan = false,
  track,
  kind = "software",
  ageFlag = false,
  team = [],
  priorHours = 0,
  reviewFields = [],
  firstAnswers = {},
  firstPass,
  aiSuggestion,
  overlap,
  findings = [],
  aiStart,
  aiCheck,
  aiMax,
  currentName,
  currentDescription,
  currentImageUrl,
  isSuper = false,
  canEditSubmission = false,
  canEditFields = true,
  defaultRevealName = true,
  defaultNotifyOnResubmit = false,
  initialReviewMacros = [],
  teamMacros = [],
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
  /** The claim to the minute, for showing. A sample ship has none. */
  claimedMinutes?: number;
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
  /** Hours approved on an earlier ship of an update; a team's total starts from them. */
  priorHours?: number;
  /** The owners' extra questions for this ship (Review settings, Review fields). Real ships only. */
  reviewFields?: ReviewField[];
  /** The first pass's answers to them, by field id. */
  firstAnswers?: Record<string, string>;
  /** The first pass's own audit note + builder note, so the final reviewer
   * starts from what was already written instead of a blank form. */
  /** Set when the AI time check found AI-assisted time. */
  aiSuggestion?: AiSuggestion;
  /** Hours another approval already covered (overlap.ts). Solo ships on their first approval. */
  overlap?: Overlap;
  /** What the automated checks flagged on this ship, with any dismissal. */
  findings?: ShownFinding[];
  /** What the "AI hours" box opens with: the earlier pass's figure, or the time check's. */
  aiStart?: number;
  /** The time check's AI hours, shown while the box is empty. */
  aiCheck?: number;
  /** The new hours on this ship; hours approved earlier are not counted again. */
  aiMax?: number;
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
  /** Shortcuts the owners added for every reviewer. */
  teamMacros?: CustomReviewMacro[];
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
  // Time another approval already covered is off from the start, unless an earlier reviewer put it back.
  const overlapHours = overlap && team.length <= 1 && priorHours <= 0 ? round1(Math.min(overlap.hours, claimedHours)) : 0;
  const overlapWhere = overlap?.where ?? "";
  const autoAi = overlapHours > 0 ? aiAfter(aiSuggestion?.aiHours ?? 0, claimedHours, overlapHours) : 0;
  const baseHours = overlapHours > 0 && !secondPass ? creditAfter(claimedHours, overlapHours, autoAi) : round1(Math.min(defaultHours ?? claimedHours, claimedHours));
  const startOverlap = overlapHours > 0 && (!secondPass || Math.abs(baseHours - creditAfter(claimedHours, overlapHours, aiStart ?? 0)) < 0.05);
  const [overlapOn, setOverlapOn] = useState(startOverlap);
  const off = overlapOn ? overlapHours : 0;
  /** What the hours box holds with `ai` AI hours and the overlap on or off. */
  const creditWith = (ai: number, cut = off) => creditAfter(claimedHours, cut, ai);
  const reasonWith = (ai: number, cut = off) => cutReason({ claimed: claimedHours, off: cut, where: overlapWhere, ai, paid: priorHours });
  const [soloHours, setHours] = useState(baseHours);
  const [hoursInput, setHoursInput] = useState(String(baseHours));
  // Why changes were asked for (a CHANGE_REASONS code). "track" tells the builder they may change the track.
  const [changeReason, setChangeReason] = useState<ChangeReason | "">("");
  // A team ship is credited person by person, and its total is their sum. An entry here is what is typed for one person.
  const isTeam = team.length > 1;
  // A total cut saved without per-person figures is shared out, so the boxes start at what was decided.
  const teamKept = team.reduce((sum, person) => sum + person.hours, 0);
  const share = defaultHours !== undefined && teamKept > 0 && defaultHours - priorHours < teamKept - 0.15 ? Math.max(0, defaultHours - priorHours) / teamKept : 1;
  const startFor = (person: PersonHours): PersonValue => {
    const ai = person.aiStart ?? 0;
    // A first pass nobody has started opens at the check's figure; a later one at what the entries keep.
    const credit = !secondPass && ai > 0 ? personCredit(person.claimed, ai, person.hours) : round1(person.hours * share);
    return { ai: ai > 0 ? String(ai) : "", credit: String(credit) };
  };
  // Keyed by the person and their hours: a journal cut changes them without remounting the form, so their boxes start again.
  const [typed, setTyped] = useState<Record<string, PersonValue>>({});
  const keyOf = (person: PersonHours) => `${person.personId}:${person.hours}`;
  const values: Record<string, PersonValue> = Object.fromEntries(team.map((person) => [person.personId, typed[keyOf(person)] ?? startFor(person)]));
  const totalOf = (all: Record<string, PersonValue>) => round1(priorHours + team.reduce((sum, person) => sum + personCreditOf(person, all[person.personId]), 0));
  const hours = isTeam ? totalOf(values) : soloHours;
  // The team table on the left follows these boxes.
  useEffect(() => {
    if (isTeam) publishTeamCredit(projectId, Object.fromEntries(team.map((person) => [person.personId, { hours: personCreditOf(person, values[person.personId]), ai: personAiOf(person, values[person.personId]) }])));
  });
  const teamClaimed = round1(priorHours + team.reduce((sum, person) => sum + person.claimed, 0));
  const teamReason = (all: Record<string, PersonValue>) =>
    teamAiReason(
      team.map((person) => {
        const ai = personAiOf(person, all[person.personId]);
        const credit = personCreditOf(person, all[person.personId]);
        const expected = ai > 0 ? personCredit(person.claimed, ai, person.most) : person.hours;
        return { name: person.name, aiHours: ai, ...(Math.abs(credit - expected) >= 0.05 ? { byHand: credit } : {}) };
      }),
      totalOf(all),
      teamClaimed,
      priorHours,
    );
  const deflated = isTeam ? hours < teamClaimed - 0.05 : hours < claimedHours;
  // claimedHours is already post-journal-deflation (payoutHours on the page),
  // so a journal-only deflation would leave `deflated` false and skip the
  // required reason. Count journal-level deflation too, and show the true
  // pre-journal total in the label.
  const needsDeflationReason = deflated || journalDeflatedHours > 0;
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
  useEffect(() => {
    if (soloHours > claimedHours) {
      setHours(claimedHours);
      setHoursInput(String(claimedHours));
    }
  }, [claimedHours, soloHours]);

  // On an update the box holds the new hours; what is sent is still the ship's total.
  const [newText, setNewText] = useState<string | null>(null);
  const maxNew = round1(Math.max(0, claimedHours - priorHours));
  const setTotal = (total: number) => {
    hoursEditedRef.current = true;
    setHours(total);
    setHoursInput(String(total));
    dropStaleAiReason(total);
    saveDraft({ hours: total });
  };
  // AI-assisted hours count one third: typing them sets the hours to credit and the reason. Typing the hours leaves them alone.
  const [aiInput, setAiInput] = useState(startOverlap && !secondPass ? String(autoAi) : aiStart === undefined ? "" : String(aiStart));
  const aiLimit = round1(Math.max(0, aiMax ?? claimedHours));
  const aiValue = Math.min(aiLimit, Math.max(0, Number(aiInput) || 0));
  const lastAiReason = useRef(startOverlap ? reasonWith(secondPass ? (aiStart ?? 0) : autoAi) : (aiSuggestion?.reason ?? ""));
  const onAiHours = (raw: string) => {
    setAiInput(raw);
    hoursEditedRef.current = true;
    const ai = round1(Math.min(aiLimit, Math.max(0, Number(raw) || 0)));
    const next = creditWith(ai);
    setHours(next);
    setHoursInput(String(next));
    const reason = reasonWith(ai);
    const box = deflationReasonRef.current;
    // A reason the reviewer wrote themselves stays.
    if (box) {
      if (!box.value.trim() || box.value === lastAiReason.current) box.value = reason;
    } else if (reason) pendingDraft.current = { deflationReason: reason };
    lastAiReason.current = reason;
    saveDraft({ hours: next, aiHours: raw });
  };

  // The filled-in reason quotes a total. Once the hours are typed to something else it says so, and asks why.
  const dropStaleAiReason = (next: number) => {
    const box = deflationReasonRef.current;
    if (!box || box.value !== lastAiReason.current || !lastAiReason.current) return;
    const byHand = aiValue > 0 ? aiReasonByHand(aiValue, round1(next - priorHours)) : off > 0 ? `Changed by hand to ${next}h, ${BY_HAND}` : "";
    const reason = next === creditWith(aiValue) ? reasonWith(aiValue) : [off > 0 ? reasonWith(0) : "", byHand].filter(Boolean).join(" ");
    box.value = reason;
    lastAiReason.current = reason;
  };

  // The filled-in reason follows the boxes; one the reviewer wrote themselves stays.
  const followReason = (reason: string) => {
    const box = deflationReasonRef.current;
    if (box) {
      if (!box.value.trim() || box.value === lastAiReason.current) box.value = reason;
    } else if (reason) pendingDraft.current = { deflationReason: reason };
    lastAiReason.current = reason;
  };
  // Taking the overlap off or putting it back leaves the AI share as it was.
  const onOverlap = (on: boolean) => {
    const cut = on ? overlapHours : 0;
    const full = round1(Math.min(aiLimit, aiCheck || aiSuggestion?.aiHours || 0));
    const ai = aiValue <= 0 ? 0 : Math.abs(aiValue - aiAfter(full, claimedHours, off)) < 0.05 ? aiAfter(full, claimedHours, cut) : aiAfter(aiValue, claimedHours - off, cut - off);
    const next = creditWith(ai, cut);
    setOverlapOn(on);
    hoursEditedRef.current = true;
    setAiInput(ai > 0 ? String(ai) : "");
    setHours(next);
    setHoursInput(String(next));
    followReason(reasonWith(ai, cut));
    saveDraft({ hours: next, aiHours: ai > 0 ? String(ai) : "", overlapOn: on });
  };
  // A journal deflation changes the hours the AI share applies to. The share stays, so the AI hours and, unless the reviewer
  // typed their own figure, the credited hours follow the new claim.
  const claimBefore = useRef(claimedHours);
  useEffect(() => {
    const before = claimBefore.current;
    claimBefore.current = claimedHours;
    if (isTeam || before === claimedHours || aiValue <= 0 || before - priorHours <= 0) return;
    const ai = round1(Math.max(0, (aiValue * (claimedHours - priorHours)) / (before - priorHours)));
    setAiInput(String(ai));
    if (Math.abs(hours - creditAfter(before, off, aiValue)) >= 0.05 && hoursEditedRef.current) return;
    const next = creditWith(ai);
    setHours(next);
    setHoursInput(String(next));
    followReason(reasonWith(ai));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a changed claim moves these.
  }, [claimedHours]);

  const putPerson = (person: PersonHours, next: PersonValue, fromAi: boolean) => {
    const all = { ...values, [person.personId]: next };
    setTyped((before) => ({ ...before, [keyOf(person)]: next }));
    // A change by hand keeps the AI split in the reason and asks why.
    if (fromAi || deflationReasonRef.current?.value === lastAiReason.current) followReason(teamReason(all));
    saveDraft({ team: all });
  };
  const onPersonAi = (person: PersonHours, raw: string) => {
    const ai = personAiOf(person, { ai: raw, credit: "" });
    putPerson(person, { ai: raw, credit: String(personCredit(person.claimed, ai, person.most)) }, true);
  };
  const onPersonCredit = (person: PersonHours, raw: string) => putPerson(person, { ...values[person.personId], credit: raw }, false);
  const onPersonDone = (person: PersonHours) => {
    const now = values[person.personId];
    const next = { ai: now.ai === "" ? "" : String(personAiOf(person, now)), credit: String(personCreditOf(person, now)) };
    if (next.ai !== now.ai || next.credit !== now.credit) setTyped((before) => ({ ...before, [keyOf(person)]: next }));
  };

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
    if (draft && !serverIsNewer(draft, serverDraft?.draft)) {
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
    // Nobody has written anything yet and the box starts at the suggestion, so its reason starts filled in too.
    if (!draft && startOverlap && !secondPass) pendingDraft.current = { deflationReason: lastAiReason.current };
    else if (!draft && aiSuggestion && baseHours === aiSuggestion.hours) pendingDraft.current = { deflationReason: aiSuggestion.reason };
    if (!draft && isTeam && !secondPass && teamReason(values)) {
      lastAiReason.current = teamReason(values);
      pendingDraft.current = { deflationReason: lastAiReason.current };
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
    for (const field of reviewFields) {
      const name = `${FIELD_PREFIX}${field.id}`;
      const saved = draft[name];
      const input = formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
      if (typeof saved !== "string" || !input) continue;
      if (field.kind === "checkbox") input.checked = saved === "1";
      else input.value = saved;
    }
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
      const restored = typeof draft.overlapOn === "number" ? draft.overlapOn === 1 && overlapHours > 0 : overlapOn;
      setOverlapOn(restored);
      if (typeof draft.aiHours === "string") {
        setAiInput(draft.aiHours);
        // So a restored reason that was filled in still follows the box.
        lastAiReason.current = reasonWith(Number(draft.aiHours) || 0, restored ? overlapHours : 0);
      }
    }
    if (isTeam) {
      const saved = team.flatMap((person) => {
        const credit = draft[`personHours:${person.personId}:${person.hours}`];
        const ai = draft[`personAi:${person.personId}:${person.hours}`];
        return typeof credit === "string" && typeof ai === "string" ? [[keyOf(person), { ai, credit }] as const] : [];
      });
      setTyped(Object.fromEntries(saved));
      lastAiReason.current = teamReason({ ...values, ...Object.fromEntries(saved.map(([key, value]) => [key.slice(0, key.lastIndexOf(":")), value])) });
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
  const saveDraft = (overrides?: { hours?: number; aiHours?: string; overlapOn?: boolean; changeReason?: string; team?: Record<string, PersonValue> }) => {
    onEdit();
    const snapshot = {
      savedAt: Date.now(),
      hours: overrides?.hours ?? hours,
      aiHours: overrides?.aiHours ?? aiInput,
      baseHours,
      overlapOn: (overrides?.overlapOn ?? overlapOn) ? 1 : 0,
      changeReason: overrides?.changeReason ?? changeReason,
      technicalFeatures: technicalFeaturesRef.current?.value ?? "",
      deflationReason: deflationReasonRef.current?.value ?? "",
      ageJustification: ageJustificationRef.current?.value ?? "",
      notes: notesRef.current?.value ?? "",
      note: noteRef.current?.value ?? "",
      ...Object.fromEntries(
        reviewFields.map((field) => {
          const name = `${FIELD_PREFIX}${field.id}`;
          const input = formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
          return [name, field.kind === "checkbox" ? (input?.checked ? "1" : "") : (input?.value ?? "")];
        }),
      ),
      ...(isTeam
        ? Object.fromEntries(
            team.flatMap((person) => {
              const value = (overrides?.team ?? values)[person.personId];
              return [[`personHours:${keyOf(person)}`, value.credit], [`personAi:${keyOf(person)}`, value.ai]];
            }),
          )
        : {}),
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
  const [asking, setAsking] = useState(false);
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
          send: () => leaveActions.sendVerdictOnLeave(waiting),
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

  const control = (name: string) => formRef.current?.querySelector<HTMLInputElement>(`[name="${name}"]`);
  const needsFor = (verdict: string): Needs => ({
    verdict,
    value: (name) => control(name)?.value ?? "",
    checked: (name) => control(name)?.checked ?? false,
    needsDeflationReason,
    ageFlag,
    reviewFields,
  });

  // What Approve still needs, listed above the buttons. The fields are uncontrolled, so this reads them after each render (a
  // restored draft, lowered hours) and on each keystroke. Before the first read it is the list for an empty form.
  const [needed, setNeeded] = useState(() =>
    missingFields({ verdict: "approved", value: () => "", checked: () => false, needsDeflationReason, ageFlag, reviewFields }).map((m) => m.name),
  );
  const refreshNeeded = () => {
    const next = missingFields(needsFor("approved")).map((m) => m.name);
    setNeeded((now) => (now.join() === next.join() ? now : next));
  };
  useEffect(refreshNeeded);
  const needs = needed.map((name) => ({ name, label: FIELD_LABEL[name] ?? reviewFields.find((f) => `${FIELD_PREFIX}${f.id}` === name)?.label ?? name }));
  const goToField = (name: string) => {
    const field = control(name);
    if (!field) return;
    unfold(field);
    field.focus();
  };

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
        unfold(field);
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
    if (verdict !== "needs_changes") setAsking(false);
    if (claim.state === "refused") return fail(null, claim.message);
    if (verdict === "needs_changes" && hasUnfilledMacroPlaceholder(noteRef.current?.value ?? "")) {
      return fail(noteRef.current, "Specify what's missing from the README before requesting changes.");
    }
    const missing = firstMissingField(needsFor(verdict));
    if (missing) return fail(control(missing.name), missing.message);
    // Anything else the browser would reject (an hours value off the 0.1 step,
    // above the cap, ...): named here, since its own bubble can be scrolled
    // out of view.
    const invalid = formRef.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      "input:invalid, textarea:invalid, select:invalid",
    );
    if (invalid) return fail(invalid, `${fieldLabel(invalid.name)}: ${invalid.validationMessage}`);
    setStepError("");
    // Request changes takes two presses: the first offers the preset reasons, the second sends. A press still takes the claim.
    if (verdict === "needs_changes" && !asking) {
      onEdit();
      setAsking(true);
      return false;
    }
    setAsking(false);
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

  // The reason step, between the first and second press of Request changes.
  const reasonRef = useRef<HTMLDivElement>(null);
  const reasonOpen = asking && pendingVerdict === null && claim.state !== "refused";
  useEffect(() => {
    if (!reasonOpen) return;
    const group = reasonRef.current;
    (group?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? group?.querySelector("button"))?.focus();
  }, [reasonOpen]);
  const closeReason = () => {
    setAsking(false);
    verdictRowRef.current?.querySelector<HTMLButtonElement>('button[value="needs_changes"]')?.focus();
  };
  useEffect(() => {
    if (!reasonOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
      if (document.querySelector("dialog[open]")) return;
      ev.preventDefault();
      closeReason();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [reasonOpen]);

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
    // A team's total is its people's boxes, so no total is sent and nothing is rounded twice.
    if (!isTeam) fd.set("approvedHours", String(clampHours(hoursInput, claimedHours)));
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

  // Hours approved on an earlier ship were paid then.
  const newHours = round1(Math.max(0, hours - priorHours));
  const ore = Math.max(0, creditFor(hours * 60).ore - creditFor(priorHours * 60).ore);
  const creditFigures = `${ore.toLocaleString()} Ore`;
  const creditHours = priorHours > 0 ? `${newHours} new h (${hours}h total)` : `${hours}h`;
  const creditLine = proposedBan ? (
    <>Overturning returns the ship to Spot check. Nothing is credited yet.</>
  ) : secondPass ? (
    <>
      Approving credits <span className="font-bold">{creditHours}</span> · {creditFigures}
    </>
  ) : (
    <>
      Proposes <span className="font-bold">{creditHours}</span> · {creditFigures} for the final pass
    </>
  );

  const reasonStep = reasonOpen ? (
    <div className="rf-reason">
      <p id={REASON_HELP_ID} className="hc-label-hint">
        Why? Optional. Press Request changes again to send, or Esc to go back.
      </p>
      <div ref={reasonRef} className="rf-reason-options" role="group" aria-label="Reason for requesting changes" aria-describedby={REASON_HELP_ID}>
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
        <button type="button" className="hc-btn hc-btn-ghost hc-btn-sm" onClick={closeReason}>
          Cancel
        </button>
      </div>
      {changeReason === "track" && (
        <p className="hc-caption text-xs">
          The builder is told the work does not fit {track} and that they may change the track. Type /track in the note to add that message.
        </p>
      )}
    </div>
  ) : null;

  // A refusal that can arrive while a reviewer is on another tab, repeated there. What the form itself still needs (stepError) stays on
  // the Review tab, where the fields are.
  const awayError =
    submitError ||
    (claim.state === "refused" ? `Can't claim this ship. ${claim.message}` : "") ||
    (serverSave === "stale" ? "A new version of the dashboard was deployed. Reload, then submit again." : "");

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
      ) : null}
    </div>
  );

  return (
    <div className="rf flex flex-col gap-4">
      {claimRow}

      <form
        ref={formRef}
        data-review-form
        onSubmit={onSubmit}
        onInput={() => {
          onEdit();
          refreshNeeded();
        }}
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
          {priorHours > 0 && newHours < UPDATE_MIN_HOURS && (
            <Callout tone="warning" icon="important">
              An update needs {UPDATE_MIN_HOURS} new hours to be approved; this has {newHours}h. Request changes instead.
            </Callout>
          )}
          <input type="hidden" name="changeReason" value={changeReason} />
          {isTeam && priorHours > 0 && <p className="hc-caption text-sm">{round1(priorHours)}h already paid, included in the total.</p>}
          {isTeam ? (
            <TeamHours people={team} values={values} total={hours} onAi={onPersonAi} onCredit={onPersonCredit} onDone={onPersonDone} />
          ) : (
          <>
          <div className="flex items-center justify-between gap-3">
            <span className="hc-label">{priorHours > 0 ? "New time" : "Total time"}</span>
            <span className="text-sm font-bold tabular-nums">{hoursAndMinutes((claimedMinutes ?? claimedHours * 60) / 60 - priorHours)}</span>
          </div>
          {/* The AI share is set by the line under the box, never typed. */}
          <input type="hidden" name="aiHours" value={aiInput} />
          {priorHours > 0 ? (
            <>
            {/* The total is what is sent; on an update it follows the new hours. */}
            <input type="hidden" name="approvedHours" value={hoursInput} />
            <InlineNumber label="Hours to credit" hint={hoursHint(journalDeflatedHours, deflated ? round1(claimedHours - hours) : 0)}>
              <Input
                type="number"
                step="0.1"
                min="0"
                max={maxNew}
                value={newText ?? String(newHours)}
                onChange={(e) => {
                  setNewText(e.target.value);
                  const num = Number(e.target.value);
                  setTotal(round1(priorHours + (Number.isFinite(num) ? Math.min(maxNew, Math.max(0, num)) : 0)));
                }}
                onBlur={() => setNewText(null)}
                className="w-28"
              />
            </InlineNumber>
            </>
          ) : (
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
                dropStaleAiReason(val);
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
          )}
          {overlapHours > 0 && (
            <OverlapLine off={overlapHours} where={overlapWhere} applied={overlapOn} ours={Math.abs(hours - creditWith(aiValue)) < 0.05} onSet={onOverlap} />
          )}
          <AiCutLine
            claimed={round1(claimedHours - priorHours - off)}
            aiHours={round1(aiValue)}
            available={aiAfter(round1(Math.min(aiLimit, aiCheck || aiStart || 0)), claimedHours - priorHours, off)}
            credit={newHours}
            most={round1(claimedHours - priorHours - off)}
            onSet={(ai) => onAiHours(String(ai))}
          />
          {priorHours > 0 && <p className="hc-caption text-sm">{round1(priorHours)}h already paid.</p>}
          </>
          )}
          {kind === "hardware" && (
            <Callout tone="info" icon="view">
              Hardware ship: check available Lapse recordings against the bill of materials. Recordings can come from linked Hackatime projects or a journal fallback. The parts need quantities and sources, and the
              design files must be in the public source.
            </Callout>
          )}
        </div>

        {reviewFields.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-[var(--border)] pt-4">
            <p className="hc-eyebrow">Review questions</p>
            {reviewFields.map((field) => <ReviewFieldInput key={field.id} field={field} answer={firstAnswers[field.id]} onChange={() => saveDraft()} />)}
          </div>
        )}

        <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-4">
          <div>
            <p className="hc-eyebrow">Audit notes</p>
            <p className="hc-caption text-xs">Internal, never shown to the builder.</p>
          </div>
          <Field
            label="Technical features"
            hint={kind === "hardware" ? "What it is, in specific terms: name the parts and what the Lapse recordings show." : undefined}
          >
            <AuditTextarea
              name="technicalFeatures"
              ref={technicalFeaturesRef}
              onChange={(e) => {
                setFeaturesLen(e.target.value.trim().length);
                saveDraft();
              }}
              placeholder={"Example: The demo features a light-mode landing page with an action button labeled \"Encode some data\" and a secondary \"Decode an image\". The encoding page has a drag-and-drop box that shows the image's resolution, total pixels and size, and lets you encode text, image, audio or a file into it. The repository has a broad README with screenshots and sections (Features, Tech Stack, How to use, Run locally). Written with React.\n\nThen cover the README (is it clear, does it explain how to run locally and how it was made) and the demo (how it is hosted)."}
              rows={5}
            />
            <span className="hc-counter" data-done={featuresLen >= TECHNICAL_FEATURES_MIN ? true : undefined}>
              {featuresLen}/{TECHNICAL_FEATURES_MIN}
            </span>
          </Field>
          {needsDeflationReason && (
            <Field
              label={`Why lower the hours? (${round1(rawClaimedHours - priorHours)}h ${priorHours > 0 ? "new " : ""}claimed → ${round1(hours - priorHours)}h credited)`}
              hint="What made you lower the hours, and by how much."
            >
              <AuditTextarea
                name="deflationReason"
                ref={deflationReasonRef}
                onChange={() => saveDraft()}
                placeholder={"Example: The HTML has AI comments like <!-- Open Graph tags -->, the CSS and JS do not and look handwritten. The commits are numerous and consistent but not descriptive (\"added css\" for all of them), so they do not show progress. I deflate 2h from the 10h submitted to approve 8h."}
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
                placeholder={"Document the builder's age at shipping vs. now."}
                rows={3}
              />
            </Field>
          )}
          <Field
            label="Additional notes"
            hint="Required to approve: a line each on originality, technical depth, execution and documentation, and why the hours stand."
          >
            <AuditTextarea
              name="notes"
              ref={notesRef}
              onChange={() => saveDraft()}
              placeholder={"Example: User is advanced, several ships in HC, active in many channels, 37 repos. 38 descriptive commits showing steady progress, like 002793b adding a loading state to the delete button (22 lines in 6 minutes) or 3af0c0b adding 200 lines in 1.2h for custom artwork. The longest gap between commits is 1.2h, which is consistent. There is 1 detailed journal adding 8h of unlapsed art made in Krita; it is their first time doing art and it looks legit. The 8h for the whole site is legit, but I still deflate to respect the guidelines."}
              rows={5}
            />
          </Field>
        </div>

        <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-4">
          {/* Hours and the audit notes come first, then what the builder reads, as in Pixl. */}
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
                  const expanded = expandMacro(input.value, input.selectionStart ?? input.value.length, [...REVIEW_MACROS, ...teamMacros, ...customMacros], { track });
                  if (expanded) {
                    input.value = expanded.value;
                    input.setSelectionRange(expanded.caret, expanded.caret);
                  }
                }
                saveDraft();
              }}
              placeholder={
                "If the site was a restaurant menu, play along and talk like you are ordering before telling them it is a great project. Finish with a short motivation like \"Keep it up!\"."
              }
              rows={4}
            />
          </Field>
          <p id={NOTE_HINT_ID} className="hc-label-hint -mt-2">
            Required. Be friendly and specific. Shortcuts: {[...REVIEW_MACROS, ...teamMacros].map((m) => m.trigger).join(", ")}.
          </p>
          <NoteWording
            noteRef={noteRef}
            projectId={projectId}
            findings={findings}
            maxLength={MAX_REVIEW_NOTE_LENGTH}
            onChange={() => saveDraft()}
            // A dismissed match no longer takes hours off, unless the reviewer has already typed their own figure.
            onDismiss={(finding) => {
              if (finding.kind === "approved" && overlapOn && Math.abs(hours - creditWith(aiValue)) < 0.05) onOverlap(false);
            }}
          />
        </div>

        <Details summary="Options">
          <div className="flex flex-col gap-3">
            <Checkbox name="revealName" value="1" defaultChecked={defaultRevealName} label={'Show my name to the builder (otherwise "the review team")'} />
            <Checkbox
              name="notifyOnResubmit"
              value="1"
              defaultChecked={defaultNotifyOnResubmit}
              label="If I request changes, tell me when they ship again"
            />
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
          </div>
        </Details>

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
          needs={needs}
          onNeed={goToField}
          reasonStep={reasonStep}
          awayError={awayError}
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
