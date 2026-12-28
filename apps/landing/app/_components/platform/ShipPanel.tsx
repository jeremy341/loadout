"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SubmissionStamp } from "@/components/effects/stamp/SubmissionStamp";
import { queueSubmissionStamp } from "@/components/effects/stamp/submission-stamp";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { cx } from "@/components/ui/cx";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/Field";
import { InlineError } from "@/components/ui/InlineError";
import { Panel } from "@/components/ui/Panel";
import type { FormState } from "@/lib/platform/actions";
import { STATUS } from "@/lib/platform/project-status";
import { checkChangeNote, UPDATE_MIN_MINUTES } from "@/lib/platform/review-rules";
import { HELD_MESSAGE } from "@/lib/platform/ship";
import { TAKE_BACK_FINAL_MESSAGE } from "@/lib/platform/submission-deadline";
import { AI_DESCRIPTION_MAX, AI_USE_CATEGORIES, CAPABILITY_STATEMENT_MAX, type AiUseCategory } from "@/lib/platform/project-record";
import { requestUpdate, submitShip, unsubmitShip } from "@/lib/platform/ship-actions";
import type { ShipItem } from "@/lib/platform/ship-gate";
import { blockingItems, shipFix, type ShipEstimate } from "@/lib/platform/ship-summary";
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

const AI_USE_LABELS: Record<AiUseCategory, string> = {
  "no-ai": "No AI",
  "research-explanation": "Research / explanation",
  debugging: "Debugging",
  autocomplete: "Autocomplete",
  "code-generation": "Code generation",
  "asset-generation": "Asset generation",
  other: "Other",
};

// Hours to one decimal, as the Ore is counted.
const tenths = (minutes: number) => Math.round(minutes / 6) / 10;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type PlateTone = "warning" | "error" | "success";

// A flat box with its own heading, one named region of the page.
function Plate({ id, title, aside, tone, className, children }: Readonly<{ id?: string; title: string; aside?: ReactNode; tone?: PlateTone; className?: string; children: ReactNode }>) {
  const titleId = useId();
  return (
    <section id={id} className={cx("pf-plate pf-ship-plate", className)} data-tone={tone} aria-labelledby={titleId}>
      <header className="pf-ship-plate-head">
        <h2 id={titleId}>{title}</h2>
        {aside ? <p className="pf-ship-aside">{aside}</p> : null}
      </header>
      {children}
    </section>
  );
}

// The checks, from the same list the server uses to refuse a submit. Only what is missing stands open, each with the link to where it
// is fixed. What passed, and what only waits and never blocks, is folded into one line.
export function ShipChecklist({ items, base, repoUrl, newMinutes, id }: Readonly<{ items: readonly ShipItem[]; base: string; repoUrl: string | null; newMinutes: number; id?: string }>) {
  const failing = items.filter((item) => item.state === "fail");
  const passed = items.filter((item) => item.state === "pass");
  const waiting = items.filter((item) => item.state === "waiting");
  const folded = [passed.length > 0 ? `${count(passed.length, "check", "checks")} passed` : null, waiting.length > 0 ? `${waiting.length} waiting` : null].filter(Boolean).join(", ");
  return (
    <div className="pf-ship-checklist" id={id}>
      {failing.length > 0 ? (
        <ul className="pf-ship-missing">
          {failing.map((item) => {
            const fix = shipFix(item.code, base, repoUrl);
            const external = fix ? !fix.href.startsWith("/") : false;
            return (
              <li key={item.code} data-state={item.state} data-code={item.code}>
                <span className="pf-ship-missing-main">
                  <strong>{item.label}<span className="pf-sr">, missing</span></strong>
                  <span className="pf-ship-reason">{item.message}</span>
                  {item.code === "update_minimum" ? (
                    <span className="pf-ship-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (newMinutes / UPDATE_MIN_MINUTES) * 100)}%` }} /></span>
                  ) : null}
                </span>
                {fix ? (
                  <Button href={fix.href} target={external ? "_blank" : undefined}>
                    {fix.label}
                    <span className="pf-sr">: {item.label}{external ? " (opens in a new tab)" : ""}</span>
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {folded ? (
        <details className="pf-ship-passed">
          <summary>{folded}</summary>
          <ul>
            {[...passed, ...waiting].map((item) => (
              <li key={item.code} data-state={item.state} data-code={item.code}>
                <span className="pf-ship-box" aria-hidden="true">
                  {item.state === "pass" ? <Image className="pf-z-icon pf-ship-tick" src="/loadout/sprites/check.png" alt="" width={32} height={32} unoptimized /> : null}
                </span>
                <span>
                  {item.label}
                  <span className="pf-sr">{item.state === "pass" ? ", done" : ", waiting"}</span>
                  {item.state === "waiting" && item.message ? <span className="pf-ship-reason">{item.message}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

type Step = { key: "check" | "describe" | "confirm"; label: string; line: string; done: boolean };

// Where the ship stands. In the check step each part links to its plate below; in the review step they are plain words, because
// Back is the way to the fields.
function ShipSteps({ steps, current, linked }: Readonly<{ steps: readonly Step[]; current: Step["key"]; linked: boolean }>) {
  return (
    <ol className="pf-ship-steps" aria-label="Steps">
      {steps.map((step, index) => {
        const body = (
          <>
            <span className="pf-ship-step-mark" aria-hidden="true">
              {step.done ? <Image className="pf-z-icon" src="/loadout/sprites/check.png" alt="" width={32} height={32} unoptimized /> : index + 1}
            </span>
            <span className="pf-ship-step-text">
              <strong>{step.label}</strong>
              <span>{step.line}</span>
            </span>
          </>
        );
        return (
          <li key={step.key} className={step.key === current ? "pf-ink" : undefined} aria-current={step.key === current ? "step" : undefined}>
            {linked ? <a href={`#ship-${step.key}`}>{body}</a> : <span className="pf-ship-step-body">{body}</span>}
          </li>
        );
      })}
    </ol>
  );
}

// What the builder gets and what happens after the button.
function ShipFacts({ estimate, shared, update }: Readonly<{ estimate: ShipEstimate; shared: boolean; update: boolean }>) {
  return (
    <>
      <dl className="pf-ship-facts">
        <div>
          <dt>{update ? "New hours" : "Hours"}</dt>
          <dd>{tenths(estimate.minutes)} h</dd>
        </div>
        <div>
          <dt>If every hour is approved{shared ? ", shared by your team" : ""}</dt>
          <dd>
            <Image className="pf-z-icon" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
            {estimate.ore} Ore
          </dd>
        </div>
      </dl>
      <p className="pf-ship-next">After you submit, the journal and the project details are locked until a reviewer decides. You can take it back until someone picks it up.</p>
    </>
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
  primary = false,
}: Readonly<{ action: (prev: FormState, data: FormData) => Promise<FormState>; projectId: string; label: string; pendingLabel: string; finalWarning?: boolean; primary?: boolean }>) {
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
      <Button type="submit" variant={primary ? "primary" : "secondary"} loading={pending} loadingLabel={pendingLabel}>{label}</Button>
      {state.status === "error" && !serverAsks ? <Callout tone="error" live>{state.message}</Callout> : null}
    </form>
  );
}

type DraftProps = Readonly<{
  projectId: string;
  projectTitle: string;
  track: string | null;
  capabilityStatement: string | null;
  aiUseCategories: AiUseCategory[];
  aiEstimatedPercent: number | null;
  aiGeneratedDescription: string | null;
  doneHref: string;
  base: string;
  repoUrl: string | null;
  estimate: ShipEstimate;
  shared: boolean;
  items: readonly ShipItem[];
  triggerReason: string | null;
  needsNote: boolean;
  reviewNote: string | null;
  reviewReason: string | null;
  needsChanges: boolean;
  isUpdate: boolean;
}>;

// The submission itself, on one page. First the checks and the fields on the left, with the summary, the confirmation and the one
// primary action on the right; that action opens the review. Then the review: what will be sent, and the action that sends it. Missing
// pieces show at their field and take focus. The server checks every rule again (checkShip), so nothing here decides alone.
function DraftFlow({ projectId, projectTitle, track, capabilityStatement: initialCapabilityStatement, aiUseCategories: initialAiUseCategories, aiEstimatedPercent: initialAiEstimatedPercent, aiGeneratedDescription: initialAiGeneratedDescription, doneHref, base, repoUrl, estimate, shared, items, triggerReason, needsNote, reviewNote, reviewReason, needsChanges, isUpdate }: DraftProps) {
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
    } else if (state.status === "error" && ["capabilityStatement", "aiUseCategories", "aiEstimatedPercent", "aiGeneratedDescription"].includes(state.field ?? "")) {
      setStage("check");
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [state]);

  // The review step takes focus on its heading when it opens.
  useEffect(() => {
    if (stage === "review") heading.current?.focus();
  }, [stage]);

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

  const serverMessage = state.status === "error" && !state.field ? state.message : null;
  const recordFieldError = (field: string) => state.status === "error" && state.field === field ? state.message : undefined;
  const selectedAiLabels = aiUseCategories.map((category) => AI_USE_LABELS[category]).join(", ");
  const hasAiDetails = aiUseCategories.length > 0 || aiEstimatedPercent.trim() !== "" || aiGeneratedDescription.trim() !== "";
  // The two questions about generated work show once there is some to describe, or an answer or an error to see.
  const asksAiDetails = aiUseCategories.some((category) => category !== "no-ai") || aiEstimatedPercent.trim() !== "" || aiGeneratedDescription.trim() !== "" || Boolean(recordFieldError("aiEstimatedPercent") ?? recordFieldError("aiGeneratedDescription"));
  const aiUseSummary = selectedAiLabels || (hasAiDetails ? "No categories selected" : "No declaration supplied");

  // The confirmation and the change note are filled in here, so the checks list holds only what is fixed elsewhere.
  const checks = items.filter((item) => item.code !== "attestation_required" && item.code !== "change_note_required");
  const left = blockingItems(items).length;
  const noteDone = !needsNote || checkChangeNote(note).ok;
  const steps: Step[] = [
    { key: "check", label: "Check", line: left > 0 ? `${left} left` : "All passed", done: left === 0 },
    { key: "describe", label: "Describe", line: !needsNote ? "Optional" : noteDone ? "Written" : "Note needed", done: needsNote && noteDone },
    { key: "confirm", label: "Confirm", line: "Read and send", done: false },
  ];
  const current: Step["key"] = stage === "review" ? "confirm" : left > 0 ? "check" : noteDone ? "confirm" : "describe";
  const facts = <ShipFacts estimate={estimate} shared={shared} update={isUpdate} />;

  if (stage === "review") {
    return (
      <form action={action} className="pf-ship-flow" noValidate>
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="changeNote" value={needsNote ? note : ""} />
        <input type="hidden" name="attested" value={attested ? "on" : ""} />
        <input type="hidden" name="capabilityStatement" value={capabilityStatement} />
        <input type="hidden" name="aiDeclarationPresent" value="1" />
        {aiUseCategories.map((category) => <input key={category} type="hidden" name="aiUseCategories" value={category} />)}
        <input type="hidden" name="aiEstimatedPercent" value={aiEstimatedPercent} />
        <input type="hidden" name="aiGeneratedDescription" value={aiGeneratedDescription} />
        <ShipSteps steps={steps} current={current} linked={false} />
        <div className="pf-ship-cols">
          <Panel
            title={<h2 className="pf-ship-review-title" ref={heading} tabIndex={-1}>Review before you submit</h2>}
            as="div"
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
          </Panel>
          <Plate title="This ship" className="pf-ship-side">
            {facts}
            {serverMessage ? <Callout tone="error" live>{serverMessage}</Callout> : null}
            <div className="pf-ship-send">
              <Button type="submit" variant="primary" loading={pending} loadingLabel="Submitting">Submit for review</Button>
              <Button onClick={() => setStage("check")} disabled={pending}>Back</Button>
            </div>
          </Plate>
        </div>
      </form>
    );
  }

  return (
    <div className="pf-ship-flow">
      <ShipSteps steps={steps} current={current} linked />
      <div className="pf-ship-cols">
        <div className="pf-ship-work">
          {needsChanges ? (
            <Plate title="Changes requested" tone="warning">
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
                <p>{reviewReason && REASON_STEP[reviewReason] ? REASON_STEP[reviewReason] : "Fix what the note describes in your project and journal."} Then say below what you changed.</p>
              </div>
            </Plate>
          ) : null}
          <Plate id="ship-check" title={left > 0 ? "Still missing" : "Nothing missing"} tone={left > 0 ? "warning" : "success"}>
            <ShipChecklist items={checks} base={base} repoUrl={repoUrl} newMinutes={estimate.minutes} id="ship-checklist" />
          </Plate>
          <Plate id="ship-describe" title="Describe the work" aside={needsNote ? null : "All optional"} className="pf-ship-fields">
            {needsNote ? (
              <Field
                id={noteId}
                label="What changed?"
                required
                hint={`At least 100 characters. ${note.trim().length} so far. Say what you fixed or added since the last ship.`}
                error={noteError}
              >
                <Textarea name="changeNote" maxLength={1000} rows={5} value={note} onChange={(event) => { setNote(event.target.value); setNoteError(null); }} />
              </Field>
            ) : null}
            <Field
              label="Capability Statement"
              hint="Optional. What new technical capability does this project create, expose, improve, automate, accelerate, or make easier?"
              error={recordFieldError("capabilityStatement")}
            >
              <Textarea name="capabilityStatement" rows={3} maxLength={CAPABILITY_STATEMENT_MAX} value={capabilityStatement} onChange={(event) => setCapabilityStatement(event.target.value)} />
            </Field>
            <div className="ui-field" role="group" aria-labelledby="pf-ship-ai-label" aria-describedby={recordFieldError("aiUseCategories") ? "pf-ship-ai-hint pf-ship-ai-error" : "pf-ship-ai-hint"}>
              <p className="ui-field-label" id="pf-ship-ai-label">How did you use AI?</p>
              <p className="ui-field-hint" id="pf-ship-ai-hint">Tick all that apply. No limit, but AI-assisted hours are suggested at one third (provisional).</p>
              <div className="pf-ship-ai-choices">
                {AI_USE_CATEGORIES.map((category) => (
                  <Checkbox
                    key={category}
                    name="aiUseCategories"
                    value={category}
                    label={AI_USE_LABELS[category]}
                    checked={aiUseCategories.includes(category)}
                    onChange={(event) => setAiUseCategories((chosen) => event.target.checked ? [...chosen, category] : chosen.filter((value) => value !== category))}
                  />
                ))}
              </div>
              <InlineError id="pf-ship-ai-error">{recordFieldError("aiUseCategories")}</InlineError>
            </div>
            {asksAiDetails ? (
              <>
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
              </>
            ) : null}
          </Plate>
        </div>
        <Plate id="ship-confirm" title="This ship" className="pf-ship-side">
          {facts}
          <Checkbox
            id={tickId}
            name="attested"
            label={ATTEST_TEXT}
            checked={attested}
            onChange={(event) => { setAttested(event.target.checked); setTickError(null); }}
            error={tickError}
          />
          <div className="pf-ship-send">
            <Button
              variant="primary"
              disabled={Boolean(triggerReason)}
              aria-describedby={triggerReason ? reasonId : undefined}
              onClick={review}
            >
              Review submission
            </Button>
            {/* The plate on the left says it in full; here the count is enough to see, and the button is still described by the reason. */}
            {triggerReason ? <p className="pf-ship-blocked" id={reasonId}>{`${count(left, "check", "checks")} left`}<span className="pf-sr">. {triggerReason}</span></p> : null}
          </div>
        </Plate>
      </div>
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
  aiUseCategories,
  aiEstimatedPercent,
  aiGeneratedDescription,
  doneHref,
  base,
  repoUrl,
  estimate,
  shared = false,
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
  aiUseCategories: AiUseCategory[];
  aiEstimatedPercent: number | null;
  aiGeneratedDescription: string | null;
  // Where a saved submission goes: the project's Ship tab.
  doneHref: string;
  // The project's own page, which the Fix links start from, and its saved source address.
  base: string;
  repoUrl: string | null;
  // The new minutes in this ship and the Ore they are worth if all are approved. Shared: other people are credited from it too.
  estimate: ShipEstimate;
  shared?: boolean;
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
      <div className="pf-ship-flow pf-ship-flow-status">
        <Plate title="Review status">
          <SubmissionStamp />
          <p className="pf-ship-state" data-ship="submitted">{held ? `Submitted. ${HELD_MESSAGE}` : takeBackFinal ? "Submitted. Nobody has picked it up yet." : "Submitted. Nobody has picked it up yet, so you can still take it back to edit it."}</p>
          {held ? null : <ActionButton action={unsubmitShip} projectId={projectId} label="Take it back" pendingLabel="Taking it back" finalWarning={takeBackFinal} />}
        </Plate>
      </div>
    );
  }
  if (status === "in-review" || status === "fraud-review" || status === "second-pass") {
    return (
      <div className="pf-ship-flow pf-ship-flow-status">
        <Plate title="Review status">
          <p className="pf-ship-state" data-ship={status}>{status === "second-pass" ? "Second pass: a reviewer is checking it." : status === "fraud-review" ? `${STATUS["fraud-review"].line} It can't change until they decide.` : "A reviewer is looking at your ship. It can't change until they decide."}</p>
        </Plate>
      </div>
    );
  }
  if (status === "banned") {
    return (
      <div className="pf-ship-flow pf-ship-flow-status">
        <Plate title="Review status" tone="error">
          <p className="pf-ship-state" data-ship="banned">This project was banned. Ask support.</p>
        </Plate>
      </div>
    );
  }
  if (status === "approved") {
    return (
      <div className="pf-ship-flow pf-ship-flow-status">
        {reviewNote ? (
          <Plate title="Reviewer feedback" tone="success">
            <div className="pf-ship-note" role="note">
              <p>{reviewNote}</p>
            </div>
          </Plate>
        ) : null}
        <Plate title="Review status" tone="success">
          <p className="pf-ship-state" data-ship="approved">Approved. Made changes since? Open an update, then ship again with a note on what changed. Only new hours pay.</p>
          {approvedMinutes > 0 ? <p className="pf-hint">{`Credited ${Math.round(approvedMinutes / 6) / 10} approved hours.`}</p> : null}
          <ActionButton action={requestUpdate} projectId={projectId} label="Request an update" pendingLabel="Opening" primary />
        </Plate>
      </div>
    );
  }
  return (
    <DraftFlow
      projectId={projectId}
      projectTitle={projectTitle}
      track={track}
      capabilityStatement={capabilityStatement}
      aiUseCategories={aiUseCategories}
      aiEstimatedPercent={aiEstimatedPercent}
      aiGeneratedDescription={aiGeneratedDescription}
      doneHref={doneHref}
      base={base}
      repoUrl={repoUrl}
      estimate={estimate}
      shared={shared}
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
