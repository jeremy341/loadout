"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import { SubmissionStamp } from "@/components/effects/stamp/SubmissionStamp";
import { queueSubmissionStamp } from "@/components/effects/stamp/submission-stamp";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/Field";
import { InlineError } from "@/components/ui/InlineError";
import { Panel } from "@/components/ui/Panel";
import type { FormState } from "@/lib/platform/actions";
import { STATUS } from "@/lib/platform/project-status";
import { shipChecksLeft, shipChecksLine } from "@/lib/platform/project-tabs";
import { checkChangeNote } from "@/lib/platform/review-rules";
import { HELD_MESSAGE } from "@/lib/platform/ship";
import { TAKE_BACK_FINAL_MESSAGE } from "@/lib/platform/submission-deadline";
import { AI_DESCRIPTION_MAX, AI_USE_CATEGORIES, CAPABILITY_STATEMENT_MAX, type AiUseCategory } from "@/lib/platform/project-record";
import { requestUpdate, submitShip, unsubmitShip } from "@/lib/platform/ship-actions";
import type { ShipItem } from "@/lib/platform/ship-gate";
import "./ship.css";

const idle: FormState = { status: "idle" };
const ATTEST_TEXT = "I confirm this is not school work and not paid Hack Club work.";
const REASON_TEXT: Record<string, string> = {
  track: "Does not fit the track",
  readme: "README missing steps",
  hours: "Hours do not match the work",
  ai: "Too much AI",
  other: "Other",
};

// One plain next step per reason, restating what the reviewer chose. Reasons without a specific step use the generic one.
const REASON_STEP: Record<string, string> = {
  track: "Pick the track again in the project settings. It is open for you now.",
  readme: "Add the missing steps to your README.",
  hours: "Check the hours in your journal entries against the work you did.",
};

const WAIT_SR: Record<ShipItem["state"], string> = { pass: ", done", fail: ", blocked", waiting: ", waiting" };
const AI_USE_LABELS: Record<AiUseCategory, string> = {
  "no-ai": "No AI",
  "research-explanation": "Research / explanation",
  debugging: "Debugging",
  autocomplete: "Autocomplete",
  "code-generation": "Code generation",
  "asset-generation": "Asset generation",
  other: "Other",
};

// One line per check, drawn from the same list the server uses to refuse a submit. Done is a tick, not done is an empty square in the
// text colour (a to do, not an error), waiting is a dashed square and never blocks.
export function ShipChecklist({ items, id }: Readonly<{ items: readonly ShipItem[]; id?: string }>) {
  return (
    <ul className="pf-ship-checks" id={id}>
      {items.map((item) => (
        <li key={item.code} data-state={item.state} data-code={item.code}>
          <span className="pf-ship-box" aria-hidden="true">
            {item.state === "pass" ? <Image className="pf-z-icon pf-ship-tick" src="/loadout/sprites/check.png" alt="" width={32} height={32} unoptimized /> : null}
          </span>
          <span className="pf-ship-check-main">
            {item.label}
            <span className="pf-sr">{WAIT_SR[item.state]}</span>
            {item.state !== "pass" && item.message ? <span className="pf-column-reason pf-ship-reason">{item.message}</span> : null}
          </span>
          <span className="pf-ship-check-state" data-state={item.state} aria-hidden="true">
            {item.state === "pass" ? "Done" : item.state === "fail" ? "Blocked" : "Waiting"}
          </span>
        </li>
      ))}
    </ul>
  );
}

// The heading of a numbered sheet. The badge is decorative, so the sheet keeps the plain word as its name.
function StepTitle({ step, children }: Readonly<{ step: number; children: string }>) {
  return (
    <span className="pf-ship-step-title">
      <span className="pf-z-step" aria-hidden="true">{step}</span>
      {children}
    </span>
  );
}

// "Take it back" and "Request an update": one button, one server action, the page refreshes with the new status. With finalWarning
// (or once the server asks), the warning shows above the button and has to be ticked first.
function ActionButton({
  action,
  projectId,
  label,
  pendingLabel,
  finalWarning = false,
}: Readonly<{ action: (prev: FormState, data: FormData) => Promise<FormState>; projectId: string; label: string; pendingLabel: string; finalWarning?: boolean }>) {
  const [state, run, pending] = useActionState(action, idle);
  const router = useRouter();
  useEffect(() => {
    if (state.status === "saved") router.refresh();
  }, [state, router]);
  const serverAsks = state.status === "error" && state.field === "confirmFinal";
  return (
    <form action={run} className="pf-ship-action">
      <input type="hidden" name="projectId" value={projectId} />
      {finalWarning || serverAsks ? (
        <>
          <Callout tone="warning" live={serverAsks}>{TAKE_BACK_FINAL_MESSAGE}</Callout>
          <Checkbox name="confirmFinal" value="yes" required label="I understand I can't submit it again" />
        </>
      ) : null}
      <Button type="submit" variant="primary" loading={pending} loadingLabel={pendingLabel}>{label}</Button>
      {state.status === "error" && !serverAsks ? <Callout tone="error" live>{state.message}</Callout> : null}
    </form>
  );
}

type DraftProps = Readonly<{
  projectId: string;
  projectTitle: string;
  track: string | null;
  capabilityStatement: string | null;
  researchMode: boolean | null;
  aiUseCategories: AiUseCategory[];
  aiEstimatedPercent: number | null;
  aiGeneratedDescription: string | null;
  doneHref: string;
  items: readonly ShipItem[];
  triggerReason: string | null;
  needsNote: boolean;
  reviewNote: string | null;
  reviewReason: string | null;
  needsChanges: boolean;
  isUpdate: boolean;
}>;

// The submission itself, in two steps on one page. "Check": the checklist, the change note when one is needed and the confirmation;
// the one primary action opens the review. "Review": what will be sent, then the one primary action sends it. Missing pieces show at
// their field and take focus. The server checks every rule again (checkShip), so nothing here decides alone.
function DraftFlow({ projectId, projectTitle, track, capabilityStatement: initialCapabilityStatement, researchMode: initialResearchMode, aiUseCategories: initialAiUseCategories, aiEstimatedPercent: initialAiEstimatedPercent, aiGeneratedDescription: initialAiGeneratedDescription, doneHref, items, triggerReason, needsNote, reviewNote, reviewReason, needsChanges, isUpdate }: DraftProps) {
  const router = useRouter();
  // A saved ship leaves for the project's Ship tab from here, not from an effect: the page re-renders as "submitted" the moment the
  // server answers, which unmounts this component before an effect could run.
  const [state, action, pending] = useActionState(async (previous: FormState, data: FormData) => {
    const result = await submitShip(previous, data);
    if (result.status === "saved") {
      queueSubmissionStamp(projectId);
      router.push(doneHref);
      router.refresh();
    }
    return result;
  }, idle);
  const [stage, setStage] = useState<"check" | "review">("check");
  const [note, setNote] = useState("");
  const [attested, setAttested] = useState(false);
  const [capabilityStatement, setCapabilityStatement] = useState(initialCapabilityStatement ?? "");
  const [researchMode, setResearchMode] = useState(Boolean(initialResearchMode));
  const [aiUseCategories, setAiUseCategories] = useState<AiUseCategory[]>(initialAiUseCategories);
  const [aiEstimatedPercent, setAiEstimatedPercent] = useState(initialAiEstimatedPercent === null ? "" : String(initialAiEstimatedPercent));
  const [aiGeneratedDescription, setAiGeneratedDescription] = useState(initialAiGeneratedDescription ?? "");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [tickError, setTickError] = useState<string | null>(null);
  const noteId = useId();
  const tickId = useId();
  const reasonId = useId();
  const heading = useRef<HTMLHeadingElement>(null);

  // The server's answer. A saved ship leaves for the project page; an error naming the note or the confirmation goes back to its field.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (state.status === "error" && state.field === "changeNote") {
      setStage("check");
      setNoteError(state.message);
    } else if (state.status === "error" && state.field === "attested") {
      setStage("check");
      setTickError(state.message);
    } else if (state.status === "error" && ["capabilityStatement", "researchMode", "aiUseCategories", "aiEstimatedPercent", "aiGeneratedDescription"].includes(state.field ?? "")) {
      setStage("check");
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [state]);

  // The review step takes focus on its heading when it opens.
  useEffect(() => {
    if (stage === "review") heading.current?.focus();
  }, [stage]);

  // The two lines only this page can clear follow what is typed and ticked.
  const live = useMemo(
    () =>
      items.map((item) => {
        if (item.code === "attestation_required") return { ...item, state: attested ? ("pass" as const) : ("fail" as const) };
        if (item.code === "change_note_required") return { ...item, state: checkChangeNote(note).ok ? ("pass" as const) : ("fail" as const) };
        return item;
      }),
    [items, attested, note],
  );

  const review = () => {
    const noteProblem = needsNote ? checkChangeNote(note) : null;
    const missingNote = noteProblem && !noteProblem.ok ? noteProblem.message : null;
    const missingTick = attested ? null : "Confirm this is not school work and not paid Hack Club work.";
    setNoteError(missingNote);
    setTickError(missingTick);
    if (missingNote) document.getElementById(noteId)?.focus();
    else if (missingTick) document.getElementById(tickId)?.focus();
    else {
      setStage("review");
    }
  };

  // The same "N ship checks left." line as the project's Ship tab, following what is typed and ticked here.
  const checksLine = shipChecksLine(shipChecksLeft(live));
  const serverMessage = state.status === "error" && !state.field ? state.message : null;
  const recordFieldError = (field: string) => state.status === "error" && state.field === field ? state.message : undefined;
  const selectedAiLabels = aiUseCategories.map((category) => AI_USE_LABELS[category]).join(", ");
  const hasAiDetails = aiUseCategories.length > 0 || aiEstimatedPercent.trim() !== "" || aiGeneratedDescription.trim() !== "";
  const aiUseSummary = selectedAiLabels || (hasAiDetails ? "No categories selected" : "No declaration supplied");

  if (stage === "review") {
    return (
      <form action={action} className="pf-ship-flow" noValidate>
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="changeNote" value={needsNote ? note : ""} />
        <input type="hidden" name="attested" value={attested ? "on" : ""} />
        <input type="hidden" name="capabilityStatement" value={capabilityStatement} />
        <input type="hidden" name="researchModePresent" value="1" />
        <input type="hidden" name="researchMode" value={researchMode ? "on" : "false"} />
        <input type="hidden" name="aiDeclarationPresent" value="1" />
        {aiUseCategories.map((category) => <input key={category} type="hidden" name="aiUseCategories" value={category} />)}
        <input type="hidden" name="aiEstimatedPercent" value={aiEstimatedPercent} />
        <input type="hidden" name="aiGeneratedDescription" value={aiGeneratedDescription} />
        <Panel
          title={<h2 className="pf-ship-review-title" ref={heading} tabIndex={-1}>Review before you submit</h2>}
          as="div"
          tone="accent"
          className="pf-ship-panel pf-ship-review-panel"
          bodyClassName="pf-ship-panel-body"
        >
          <dl className="pf-ship-summary">
            <div>
              <dt>Project</dt>
              <dd>{projectTitle}</dd>
            </div>
            <div>
              <dt>Track</dt>
              <dd>{track ?? "Not picked"}</dd>
            </div>
            <div>
              <dt>Capability Statement</dt>
              <dd className="pf-ship-summary-note">{capabilityStatement.trim() || "Not supplied"}</dd>
            </div>
            <div>
              <dt>Research Mode</dt>
              <dd>{researchMode ? "Marked" : "Not marked"}</dd>
            </div>
            <div>
              <dt>AI use</dt>
              <dd className="pf-ship-summary-note">
                {aiUseSummary}
                {aiEstimatedPercent.trim() ? ` · ${aiEstimatedPercent.trim()}% estimated AI-generated implementation` : ""}
                {aiGeneratedDescription.trim() ? ` · ${aiGeneratedDescription.trim()}` : ""}
              </dd>
            </div>
            {needsNote ? (
              <div>
                <dt>What changed</dt>
                <dd className="pf-ship-summary-note">{note.trim()}</dd>
              </div>
            ) : null}
            <div>
              <dt>Confirmed</dt>
              <dd>{ATTEST_TEXT}</dd>
            </div>
          </dl>
          <p className="pf-hint">After you submit, the journal and the project details are locked until a reviewer decides. You can take it back until someone picks it up.</p>
          {serverMessage ? <Callout tone="error" live>{serverMessage}</Callout> : null}
          <ActionBar label="Submit">
            <Button onClick={() => setStage("check")} disabled={pending}>Back</Button>
            <Button type="submit" variant="primary" loading={pending} loadingLabel="Submitting">Submit for review</Button>
          </ActionBar>
        </Panel>
      </form>
    );
  }

  return (
    <div className="pf-ship-flow">
      {needsChanges ? (
        <Panel title="Changes requested" tone="warning" className="pf-ship-panel pf-ship-feedback" bodyClassName="pf-ship-panel-body">
          <div className="pf-ship-returned" data-testid="ship-returned">
            {reviewReason && REASON_TEXT[reviewReason] ? <p className="pf-ship-returned-reason">{`Reason: ${REASON_TEXT[reviewReason]}`}</p> : null}
            {reviewNote ? (
              <div className="pf-ship-note" role="note">
                <p className="pf-ship-note-title">Reviewer note</p>
                <p>{reviewNote}</p>
              </div>
            ) : (
              <p className="pf-hint">The reviewer did not leave a written note.</p>
            )}
            <ol className="pf-ship-returned-steps">
              <li>{reviewReason && REASON_STEP[reviewReason] ? REASON_STEP[reviewReason] : "Fix what the note describes in your project and journal."}</li>
              <li>Check the list below. Anything not done yet is still open.</li>
              <li>Submit for review again and say what changed in the change note.</li>
            </ol>
          </div>
        </Panel>
      ) : null}
      <Panel title={<StepTitle step={1}>Requirements</StepTitle>} action={checksLine ? <p className="pf-ship-left">{checksLine}</p> : null} tone={live.some((item) => item.state === "fail") ? "warning" : live.every((item) => item.state === "pass") ? "success" : "accent"} className="pf-ship-panel pf-ship-requirements" bodyClassName="pf-ship-panel-body">
        <ShipChecklist items={live} id="ship-checklist" />
      </Panel>
      <Panel title={<StepTitle step={2}>Submit</StepTitle>} tone={triggerReason ? "warning" : "accent"} className="pf-ship-panel pf-ship-submit" bodyClassName="pf-ship-panel-body">
        {isUpdate ? <p className="pf-hint">This is an update ship. Add a note on what changed. Only new hours pay.</p> : null}
        <Field
          label="Capability Statement"
          hint="What new technical capability does this project create, expose, improve, automate, accelerate, or make easier?"
          error={recordFieldError("capabilityStatement")}
        >
          <Textarea name="capabilityStatement" rows={4} maxLength={CAPABILITY_STATEMENT_MAX} value={capabilityStatement} onChange={(event) => setCapabilityStatement(event.target.value)} />
        </Field>
        <Checkbox
          name="researchMode"
          label="Research Mode"
          hint="A modifier for a technical experiment, reproduction, benchmark, reverse-engineering effort, or investigation. It stays in the selected technical track."
          checked={researchMode}
          onChange={(event) => setResearchMode(event.target.checked)}
          error={recordFieldError("researchMode")}
        />
        <div className="ui-field" role="group" aria-labelledby="pf-ship-ai-label" aria-describedby={recordFieldError("aiUseCategories") ? "pf-ship-ai-hint pf-ship-ai-error" : "pf-ship-ai-hint"}>
          <p className="ui-field-label" id="pf-ship-ai-label">How did you use AI?</p>
          <p className="ui-field-hint" id="pf-ship-ai-hint">Select the categories that apply. The plan does not set a percentage limit.</p>
          <div className="pf-ship-ai-choices">
            {AI_USE_CATEGORIES.map((category) => (
              <Checkbox
                key={category}
                name="aiUseCategories"
                value={category}
                label={AI_USE_LABELS[category]}
                checked={aiUseCategories.includes(category)}
                onChange={(event) => setAiUseCategories((current) => event.target.checked ? [...current, category] : current.filter((value) => value !== category))}
              />
            ))}
          </div>
          <InlineError id="pf-ship-ai-error">{recordFieldError("aiUseCategories")}</InlineError>
        </div>
        <Field
          label="Estimated AI-generated implementation (%)"
          hint="Enter a whole percentage from 0 to 100. This estimate does not enforce a limit."
          error={recordFieldError("aiEstimatedPercent")}
        >
          <Input type="number" min="0" max="100" step="1" name="aiEstimatedPercent" value={aiEstimatedPercent} onChange={(event) => setAiEstimatedPercent(event.target.value)} />
        </Field>
        <Field label="Describe what AI generated" error={recordFieldError("aiGeneratedDescription")}>
          <Textarea name="aiGeneratedDescription" rows={3} maxLength={AI_DESCRIPTION_MAX} value={aiGeneratedDescription} onChange={(event) => setAiGeneratedDescription(event.target.value)} />
        </Field>
        {needsNote ? (
          <Field
            id={noteId}
            label="What changed?"
            hint={`At least 100 characters. ${note.trim().length} so far. Say what you fixed or added since the last ship.`}
            error={noteError}
          >
            <Textarea name="changeNote" maxLength={1000} rows={5} value={note} onChange={(event) => { setNote(event.target.value); setNoteError(null); }} />
          </Field>
        ) : null}
        <Checkbox
          id={tickId}
          name="attested"
          label={ATTEST_TEXT}
          checked={attested}
          onChange={(event) => { setAttested(event.target.checked); setTickError(null); }}
          error={tickError}
        />
        <ActionBar label="Submit">
          <Button
            variant="primary"
            disabled={Boolean(triggerReason)}
            aria-describedby={triggerReason ? reasonId : undefined}
            onClick={review}
          >
            Review submission
          </Button>
        </ActionBar>
        {triggerReason ? <p className="pf-hint pf-ship-blocked" id={reasonId}>{triggerReason}</p> : null}
      </Panel>
    </div>
  );
}

// The ship page of one project. What it offers depends on the status: submit (the two steps above), take back while plainly submitted,
// nothing while a reviewer has it, request an update once approved. The server checks every one of these again.
export function ShipPanel({
  projectId,
  projectTitle,
  track,
  capabilityStatement,
  researchMode,
  aiUseCategories,
  aiEstimatedPercent,
  aiGeneratedDescription,
  doneHref,
  status,
  held = false,
  takeBackFinal = false,
  items,
  triggerReason,
  needsNote,
  reviewNote,
  reviewReason = null,
  approvedMinutes = 0,
  isUpdate,
}: Readonly<{
  projectId: string;
  projectTitle: string;
  track: string | null;
  capabilityStatement: string | null;
  researchMode: boolean | null;
  aiUseCategories: AiUseCategory[];
  aiEstimatedPercent: number | null;
  aiGeneratedDescription: string | null;
  // Where a saved submission goes: the project's Ship tab.
  doneHref: string;
  status: string;
  // A held ship can't be taken back.
  held?: boolean;
  // Taking it back now would leave no way to submit it again (submission-deadline.ts takeBackIsFinal).
  takeBackFinal?: boolean;
  items: readonly ShipItem[];
  triggerReason: string | null;
  needsNote: boolean;
  reviewNote: string | null;
  // The code of the last "request changes" (track, readme, hours, ai, other) and the minutes a reviewer has approved so far.
  reviewReason?: string | null;
  approvedMinutes?: number;
  isUpdate: boolean;
}>) {
  if (status === "submitted") {
    return (
      <div className="pf-ship-flow">
        <Panel title="Review status" tone="accent" className="pf-ship-panel pf-ship-status" bodyClassName="pf-ship-panel-body">
          <SubmissionStamp />
          <p className="pf-ship-state" data-ship="submitted">{held ? `Submitted. ${HELD_MESSAGE}` : takeBackFinal ? "Submitted. Nobody has picked it up yet." : "Submitted. Nobody has picked it up yet, so you can still take it back to edit it."}</p>
          {held ? null : <ActionButton action={unsubmitShip} projectId={projectId} label="Take it back" pendingLabel="Taking it back" finalWarning={takeBackFinal} />}
        </Panel>
      </div>
    );
  }
  if (status === "in-review" || status === "fraud-review" || status === "second-pass") {
    return (
      <Panel title="Review status" tone="accent" className="pf-ship-panel pf-ship-status" bodyClassName="pf-ship-panel-body">
        <p className="pf-ship-state" data-ship={status}>{status === "second-pass" ? "Second pass: a reviewer is checking it." : status === "fraud-review" ? `${STATUS["fraud-review"].line} It can't change until they decide.` : "A reviewer is looking at your ship. It can't change until they decide."}</p>
      </Panel>
    );
  }
  if (status === "banned") {
    return (
      <Panel title="Review status" tone="error" className="pf-ship-panel pf-ship-status" bodyClassName="pf-ship-panel-body">
        <p className="pf-ship-state" data-ship="banned">This project was banned. Ask support.</p>
      </Panel>
    );
  }
  if (status === "approved") {
    return (
      <div className="pf-ship-flow">
        {reviewNote ? (
          <Panel title="Reviewer feedback" tone="success" className="pf-ship-panel pf-ship-feedback" bodyClassName="pf-ship-panel-body">
            <div className="pf-ship-note" role="note">
              <p>{reviewNote}</p>
            </div>
          </Panel>
        ) : null}
        <Panel title="Review status" tone="success" className="pf-ship-panel pf-ship-status" bodyClassName="pf-ship-panel-body">
          <p className="pf-ship-state" data-ship="approved">Approved. Made changes since? Open an update, then ship again with a note on what changed. Only new hours pay.</p>
          {approvedMinutes > 0 ? <p className="pf-hint">{`Credited ${Math.round(approvedMinutes / 6) / 10} approved hours.`}</p> : null}
          <ActionButton action={requestUpdate} projectId={projectId} label="Request an update" pendingLabel="Opening" />
        </Panel>
      </div>
    );
  }
  return (
    <DraftFlow
      projectId={projectId}
      projectTitle={projectTitle}
      track={track}
      capabilityStatement={capabilityStatement}
      researchMode={researchMode}
      aiUseCategories={aiUseCategories}
      aiEstimatedPercent={aiEstimatedPercent}
      aiGeneratedDescription={aiGeneratedDescription}
      doneHref={doneHref}
      items={items}
      triggerReason={triggerReason}
      needsNote={needsNote}
      reviewNote={reviewNote}
      reviewReason={reviewReason}
      needsChanges={status === "needs-changes"}
      isUpdate={isUpdate}
    />
  );
}
