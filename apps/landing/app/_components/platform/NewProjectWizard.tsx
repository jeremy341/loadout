"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { ANY_SHAPE_NOTE, TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Input, Textarea } from "@/components/ui/Field";
import { InlineError } from "@/components/ui/InlineError";
import { showCreation } from "@/components/effects/creation/creation-store";
import { createProject, type FormState } from "@/lib/platform/actions";
import { CHECKLIST_COPY, hardwareChecklist } from "@/lib/platform/build-checklist";
import { checkLinkUrl } from "@/lib/platform/profile";
import { kindOfTrack, PROJECT_DESCRIPTION_MAX, PROJECT_TITLE_MAX } from "@/lib/platform/projects";
import { SPARKS, sparkGroup, sparkPage, sparkText } from "@/lib/platform/sparks";
import {
  draftDirty,
  EMPTY_DRAFT,
  parseDraft,
  parseSavedStep,
  reachableStep,
  stepOfField,
  stepProblem,
  stepValid,
  wizardSteps,
  type WizardDraft,
} from "@/lib/platform/wizard";
import { isLastTrack, LAST_TRACK_LABEL, readMemory, rememberedChoice, rememberTrack, startingTrack } from "@/lib/platform/wizard-memory";
import { BuildChecklist } from "./BuildChecklist";
import { CodingHoursRow } from "./CodingHoursRow";
import { HackatimeProjects } from "./HackatimeProjects";
import type { HackatimePanelData } from "@/lib/platform/hackatime/oauth-data";
import { PfModal } from "./PfModal";
import { ProjectPreviewCard } from "./ProjectPreviewCard";
import { TrackIcon } from "./TrackIcon";
import "./wizard.css";
import "./wizard-steps.css";
import "./wizard-kinds.css";
import "./wizard-write.css";
import "./wizard-finish.css";
import "./wizard-states.css";

const STORAGE_KEY = "loadout-new-project";
const idle: FormState = { status: "idle" };
const DESCRIPTION_SHIP_MIN = 40;
// How long a clicked track stays on screen before the idea step, so the pick is seen landing.
const PICK_BEAT_MS = 380;
// What a builder reads when the request itself failed (it threw, timed out or the browser is offline), as opposed to an answer from the server.
const REQUEST_FAILED = "Could not create the project. Nothing was saved, and what you typed is still here. Check your connection and try again.";

const NEXT_ARROW = (
  <svg viewBox="0 0 12 12" width="14" height="14" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M1 5h8v2H1zM7 3h1v1H7zM8 4h1v1H8zM9 5h1v2H9zM8 7h1v1H8zM7 8h1v1H7z" />
  </svg>
);

// There is one wizard on its page, so its field ids are fixed names.
const FIELD_ID: Record<string, string> = {
  description: "wiz-description",
  title: "wiz-title",
  repoUrl: "wiz-repo-url",
  demoUrl: "wiz-demo-url",
};

type Action = { type: "set"; key: keyof WizardDraft; value: string } | { type: "restore"; draft: WizardDraft } | { type: "reset" };

function reduce(draft: WizardDraft, action: Action): WizardDraft {
  if (action.type === "set") return { ...draft, [action.key]: action.value };
  if (action.type === "restore") return action.draft;
  return EMPTY_DRAFT;
}

// Motion can be turned off by the system or by the Display choice.
const holdStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motionPaused === "true";

// Storage can be blocked or full, so every access is wrapped.
function readStorage(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
const PICKS_KEY = `${STORAGE_KEY}.hackatime`;

function readPicks(): string[] {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(PICKS_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [];
  }
}

function writeStorage(draft: WizardDraft | null, step = 0, keep = true, picks: readonly string[] = []) {
  try {
    if (draft && keep) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...draft, step }));
      window.sessionStorage.setItem(PICKS_KEY, JSON.stringify(picks));
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(PICKS_KEY);
    }
  } catch {
    // Nothing to do: the draft just will not survive a refresh.
  }
}

// Coding hours show as a neutral waiting row while Hackatime is off or not configured and nothing is stored. Every other state keeps
// the connection panel, which owns consent, mapping, refresh and removal of stored data.
const showsWaitingRow = (data: HackatimePanelData) => (data.state === "disabled" || data.state === "not-configured") && !data.hasStoredLink;

// The five step creation page, laid out as a full-screen room (design brief .ulpi/design/focus-and-sign-in.md). All state is one reducer; the project is posted once,
// at step 5. The server checks everything again (checkProjectInput), so the client never decides alone.
export function NewProjectWizard({
  hackatime,
  hackatimeNotice = null,
}: Readonly<{ hackatime: HackatimePanelData; hackatimeNotice?: string | null }>) {
  const router = useRouter();
  const [draft, dispatch] = useReducer(reduce, EMPTY_DRAFT);
  const [step, setStep] = useState(0);
  // Which way the last move went, so the new step comes in from that side. Zero until the builder moves: nothing slides on load.
  const [direction, setDirection] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sparkIndex, setSparkIndex] = useState(0);
  const [undo, setUndo] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);
  // True after a draft from earlier in this session was put back, until the builder dismisses the notice or starts over.
  const [restored, setRestored] = useState(false);
  // The track of the last project made in this browser, and whether the track now picked is that memory and not the builder's own pick.
  const [remembered, setRemembered] = useState<string | null>(null);
  const [preselected, setPreselected] = useState(false);
  const [picked, setPicked] = useState<readonly string[]>([]);

  const heading = useRef<HTMLHeadingElement>(null);
  const serverNote = useRef<HTMLDivElement>(null);
  const focusField = useRef<string | null>(null);
  // False until the first storage effect has run, so the empty first draft never overwrites a saved one.
  const mounted = useRef(false);
  // The step the page last moved focus for. Focus only moves when the step really changes, never on load: React Strict Mode
  // runs every effect twice in development, which used to put a focus ring on the first heading as the page opened.
  const focusedStep = useRef(0);
  // True once the builder has actually moved step. A restored draft is not a move, so it must not pull focus.
  const userMoved = useRef(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [state, action, pending] = useActionState(async (previous: FormState, data: FormData): Promise<FormState> => {
    try {
      const result = await createProject(previous, data);
      if (result.status === "saved") {
        rememberTrack(String(data.get("track") ?? ""));
        // Plays over the page change below, so it never holds it back.
        showCreation(String(data.get("title") ?? ""));
      }
      return result;
    } catch {
      // A request that throws would otherwise leave the button busy with no word. The draft is still in the browser.
      return { status: "error", message: REQUEST_FAILED };
    }
  }, idle);

  // A saved draft comes back after a refresh, and without one the browser's remembered track is picked. Both are read after mount so
  // the server and first client render agree. A restored draft wins over the memory.
  useEffect(() => {
    const text = readStorage();
    const saved = parseDraft(text);
    const memoryText = readMemory();
    /* eslint-disable react-hooks/set-state-in-effect */
    setRemembered(rememberedChoice(memoryText)?.track ?? null);
    if (!draftDirty(saved)) {
      // Nothing is lit unless the browser remembers a track; then it is picked, labelled, and not counted as typed.
      const track = startingTrack(false, "", memoryText);
      if (track) {
        dispatch({ type: "set", key: "track", value: track });
        setPreselected(true);
      }
      return;
    }
    // Reading sessionStorage has to wait for the browser, so the restore can only happen here.
    dispatch({ type: "restore", draft: saved });
    const restoredStep = parseSavedStep(text, saved);
    // A restore is not a step change by the builder, so it does not pull focus to the heading either.
    focusedStep.current = restoredStep;
    setStep(restoredStep);
    setRestored(true);
    setPicked(readPicks());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Close asks only when the builder typed or picked something. A remembered track they have not touched is not that.
  const dirty = draftDirty(draft, { ignoreTrack: preselected });

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    writeStorage(draft, step, dirty, picked);
  }, [draft, step, dirty, picked]);

  // Focus follows the step: the heading, or the field a server error names. Never on first load or a restore. Keyboard builders
  // still see the focus indicator (the heading and fields use :focus-visible, which a script's focus() shows after a key press).
  useEffect(() => {
    if (focusedStep.current === step) return;
    // A restored draft sets focusedStep to a later step before this effect first sees step 0. That is not a builder move,
    // so do not put the ring on the heading. React Strict Mode runs this setup twice on mount; the same guard covers both.
    if (step === 0 && focusedStep.current !== 0 && !userMoved.current) return;
    focusedStep.current = step;
    const wanted = focusField.current;
    focusField.current = null;
    const target = wanted ? document.getElementById(wanted) : null;
    (target ?? heading.current)?.focus();
  }, [step]);

  // The server answered. A saved project clears the draft and opens its page. An error naming a field sends the builder to
  // its step; any other error stays on the check step in the error block.
  useEffect(() => {
    if (state.status === "saved") {
      writeStorage(null);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDone(true);
      router.push(state.href ?? "/dashboard/projects");
    } else if (state.status === "error" && state.field) {
      // The server's answer arrives after render, so showing it on the right step has to happen here.
      focusField.current = FIELD_ID[state.field] ?? null;
      setErrors({ [state.field]: state.message });
      userMoved.current = true;
      setStep(stepOfField(state.field));
    } else if (state.status === "error" && state.message === REQUEST_FAILED) {
      // A failed request is announced as an alert; focus goes to it so the next press of Create is one Tab away.
      serverNote.current?.focus();
    }
  }, [state, router]);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
      if (pickTimer.current) clearTimeout(pickTimer.current);
    },
    [],
  );

  const steps = wizardSteps(draft.track);
  const stepKey = steps[Math.min(step, steps.length - 1)].key;
  const reachable = reachableStep(draft);
  const kind = kindOfTrack(draft.track);
  const sparks = sparkPage(SPARKS[sparkGroup(draft.track)], sparkIndex);

  const set = (key: keyof WizardDraft, value: string) => {
    dispatch({ type: "set", key, value });
    setErrors((current) => (current[key] ? { ...current, [key]: "" } : current));
  };

  const go = (target: number) => {
    setErrors({});
    userMoved.current = true;
    setDirection(target < step ? -1 : 1);
    setStep(target);
  };

  const next = () => {
    if (step >= steps.length - 1) return;
    const problem = stepProblem(step, draft);
    if (problem) {
      setErrors({ [problem.field]: problem.message });
      // The track step has no text field: focus lands on its first part, which the error describes.
      const target = FIELD_ID[problem.field] ? document.getElementById(FIELD_ID[problem.field]) : document.querySelector<HTMLElement>(".pf-wiz-body input[type=radio]");
      target?.focus();
      return;
    }
    go(step + 1);
  };

  const pickTrack = (name: string) => {
    set("track", name);
    setPreselected(false);
    setSparkIndex(0);
  };

  // A click on a track is the whole first step, so it moves on. Keys do not: arrowing through a radio group, and Space on a part,
  // send a click with no pointer count, and leaving mid-choice is not choosing. Enter or Next moves on from the keyboard.
  const moveOnAfterClick = (event: MouseEvent<HTMLInputElement>) => {
    if (event.detail === 0) return;
    if (pickTimer.current) clearTimeout(pickTimer.current);
    pickTimer.current = setTimeout(
      () => {
        userMoved.current = true;
        setErrors({});
        setDirection(1);
        setStep((current) => (current === 0 ? 1 : current));
      },
      holdStill() ? 0 : PICK_BEAT_MS,
    );
  };

  const applySpark = (line: string) => {
    const previous = draft.description;
    set("description", sparkText(line));
    if (undoTimer.current) clearTimeout(undoTimer.current);
    if (previous.trim()) {
      setUndo(previous);
      undoTimer.current = setTimeout(() => setUndo(null), 5000);
    } else {
      setUndo(null);
    }
  };

  // Enter in a one line field or on a radio moves on when the step is valid, and says what is wrong when it is not. It never submits.
  // The idea box is a textarea, so Enter there is a plain new line (owner, 22 Nov 2026): the builder moves on with Next.
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    const target = event.target;
    const isText = target instanceof HTMLInputElement && (target.type === "text" || target.type === "url" || target.type === "radio");
    if (isText) {
      event.preventDefault();
      next();
    }
  };

  const checkLinkOnBlur = (key: "repoUrl" | "demoUrl", label: string) => {
    const result = checkLinkUrl(draft[key], label);
    setErrors((current) => ({ ...current, [key]: result.ok ? "" : result.message }));
  };

  const trimmedLength = draft.description.trim().length;
  const hasLinks = draft.repoUrl.trim() !== "" || draft.demoUrl.trim() !== "";
  const current = steps[Math.min(step, steps.length - 1)];
  const serverMessage = state.status === "error" && !state.field ? state.message : null;

  const pickHackatime = (name: string, checked: boolean) =>
    setPicked((current) => checked ? [...new Set([...current, name])] : current.filter((entry) => entry !== name));
  // Only names the panel is showing are posted: a restored pick may have left Hackatime since.
  const pickedNames = hackatime.state === "linked" && !hackatime.lastError
    ? picked.filter((name) => hackatime.projects.some((project) => project.name === name))
    : [];

  // Drops the restored draft and begins again at the first step. A returning builder gets their last track picked again.
  const startOver = () => {
    writeStorage(null);
    dispatch({ type: "reset" });
    setPicked([]);
    const track = startingTrack(false, "", readMemory());
    if (track) dispatch({ type: "set", key: "track", value: track });
    setPreselected(track !== "");
    setErrors({});
    setUndo(null);
    setRestored(false);
    userMoved.current = true;
    setDirection(-1);
    setStep(0);
    requestAnimationFrame(() => heading.current?.focus());
  };

  const leave = () => {
    writeStorage(null);
    dispatch({ type: "reset" });
    router.push("/dashboard/projects");
  };

  const stateWord = (index: number) => (index < step ? "done" : index === step ? "current step" : "not started");

  return (
    <form className="pf-wiz" aria-label="New project" data-focus-width="creation" data-step={stepKey} action={action} noValidate onKeyDown={onKeyDown}>
      <input type="hidden" name="track" value={draft.track} />
      <input type="hidden" name="description" value={draft.description} />
      <input type="hidden" name="title" value={draft.title} />
      <input type="hidden" name="repoUrl" value={draft.repoUrl} />
      <input type="hidden" name="demoUrl" value={draft.demoUrl} />
      {pickedNames.map((name) => <input key={name} type="hidden" name="hackatimeProjectName" value={name} />)}

      <header className="pf-wiz-top">
        <div className="pf-wiz-top-row">
          <Link
            className="pf-wiz-close"
            href="/dashboard/projects"
            aria-label="Close"
            onClick={(event) => {
              if (dirty) {
                event.preventDefault();
                setLeaving(true);
              }
            }}
          >
            <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false">
              <path d="M4 4l12 12M16 4L4 16" />
            </svg>
          </Link>
          <div className="pf-wiz-bar-wrap">
            <p className="pf-sr">
              Step {step + 1} of {steps.length}: {current.label}
            </p>
            <ol className="pf-wiz-steps" aria-label="Steps">
              {steps.map((item, index) => {
                const state = index < step ? "done" : index === step ? "current" : "todo";
                return (
                  <li key={item.key} data-state={state}>
                    <button
                      type="button"
                      className="pf-wiz-step"
                      data-state={state}
                      aria-current={index === step ? "step" : undefined}
                      aria-label={`${item.label}, ${stateWord(index)}`}
                      disabled={index > reachable && index !== step}
                      onClick={() => go(index)}
                    >
                      <span className="pf-wiz-step-line" aria-hidden="true" />
                      <span className="pf-wiz-step-label">
                        <span className="pf-wiz-step-num">{String(index + 1).padStart(2, "0")}</span>
                        <span className="pf-wiz-step-name">{item.label}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </header>

      {/* The check step can be taller than the room and has nothing to focus, so its scroller takes a tab stop to be reachable by keyboard. */}
      <div
        className="pf-wiz-scroll"
        ref={(node) => {
          if (!node) return;
          const updateEdges = () => {
            node.dataset.scrollAbove = String(node.scrollTop > 1);
            node.dataset.scrollBelow = String(node.scrollHeight - node.clientHeight - node.scrollTop > 1);
          };
          const observer = new ResizeObserver(updateEdges);
          observer.observe(node);
          for (const child of node.children) observer.observe(child);
          node.addEventListener("scroll", updateEdges, { passive: true });
          updateEdges();
          return () => {
            observer.disconnect();
            node.removeEventListener("scroll", updateEdges);
          };
        }}
        {...(stepKey === "check" ? { tabIndex: 0, role: "region", "aria-label": "Check your project" } : {})}
      >
        {restored ? (
          <Callout tone="info" title="Draft restored" live className="pf-wiz-callout pf-wiz-state-notice pf-wiz-restored pf-paper">
            <div className="pf-wiz-callout-actions">
              <Button variant="ghost" onClick={startOver}>Start over</Button>
              <Button variant="ghost" onClick={() => setRestored(false)}>Dismiss</Button>
            </div>
          </Callout>
        ) : null}

        <div className="pf-wiz-body" key={step} data-step={stepKey} data-direction={direction || undefined} style={{ "--dir": direction } as CSSProperties}>
          <h1 className="pf-wiz-h1 pf-z-title" ref={heading} tabIndex={-1}>{current.heading}</h1>

          {stepKey === "track" ? (
            <div className="pf-wiz-pane">
              <p className="pf-wiz-sub">Approved hours count toward the one track you pick. You can change it until you submit.</p>
              <fieldset className="pf-wiz-kinds pf-wiz-tracks" aria-describedby="wiz-next-hint wiz-track-error">
                <legend className="pf-sr">Track</legend>
                <div className="pf-wiz-track-grid">
                  {TRACK_BUILDS.map((build, index) => {
                    const id = `wiz-track-${build.name.toLowerCase()}`;
                    const chosen = draft.track === build.name;
                    return (
                      <label className="pf-choice pf-wiz-kind pf-paper" data-track={build.name.toLowerCase()} data-n={String(index + 1).padStart(2, "0")} key={build.name}>
                        {/* The radio is named by the track alone and described by its build line (and the last-track label). */}
                        <input
                          type="radio"
                          name="track-pick"
                          value={build.name}
                          aria-label={build.name}
                          aria-describedby={`${id}-text ${id}-last`}
                          checked={chosen}
                          onChange={() => pickTrack(build.name)}
                          onClick={moveOnAfterClick}
                        />
                        <span className="pf-track-art" aria-hidden="true"><TrackIcon track={build.name} /></span>
                        <span className="pf-choice-name">{build.name}</span>
                        <span className="pf-hint" aria-hidden="true">{build.short}</span>
                        <span className="pf-track-makes" aria-hidden="true">
                          {build.makes.map((make) => <span key={make}>{make}</span>)}
                        </span>
                        {/* A screen reader hears the same thing as one sentence. */}
                        <span className="pf-sr" id={`${id}-text`}>{build.text}</span>
                        <span className="pf-track-state">
                          <span className="pf-wiz-tstate" aria-hidden="true">{chosen ? "Selected" : null}</span>
                          <span className="pf-hint pf-wiz-last" id={`${id}-last`}>{isLastTrack(build.name, remembered) ? LAST_TRACK_LABEL : null}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              {!kind && !errors.track ? <p className="pf-hint" id="wiz-next-hint">Pick a track to continue.</p> : null}
              <InlineError className="pf-wiz-field-error" id="wiz-track-error">{errors.track}</InlineError>
              <p className="pf-wiz-sub pf-wiz-any">{ANY_SHAPE_NOTE}</p>
            </div>
          ) : null}

          {stepKey === "idea" ? (
            <div className="pf-wiz-pane">
              <p className="pf-wiz-sub">It does not have to be big, clever or finished. A sentence or two is plenty.</p>
              <div className="pf-field">
                <label htmlFor={FIELD_ID.description} className="pf-sr">Your idea</label>
                <Textarea
                  id={FIELD_ID.description}
                  className="pf-wiz-idea"
                  rows={4}
                  maxLength={PROJECT_DESCRIPTION_MAX}
                  placeholder={kind === "hardware" ? "A board that..." : "A command line tool that..."}
                  value={draft.description}
                  onChange={(event) => set("description", event.target.value)}
                  onBlur={() => {
                    if (draft.description.trim() && !stepValid(1, draft)) setErrors({ description: stepProblem(1, draft)?.message ?? "" });
                  }}
                  aria-invalid={errors.description ? true : undefined}
                  aria-describedby="wiz-description-help wiz-description-error"
                />
                <div className="pf-wiz-meta">
                  {/* While the error says what is missing, the help line stays out of its way: two minimums at once read as a conflict. */}
                  <span className="pf-hint" id="wiz-description-help">
                    {errors.description
                      ? null
                      : trimmedLength > 0 && trimmedLength < DESCRIPTION_SHIP_MIN
                        ? `Reviewers read at least ${DESCRIPTION_SHIP_MIN} characters before you submit.`
                        : "At least 10 characters."}
                  </span>
                  <span className="pf-hint pf-wiz-count">{draft.description.length} / {PROJECT_DESCRIPTION_MAX}</span>
                </div>
                <InlineError className="pf-wiz-field-error" id="wiz-description-error">{errors.description}</InlineError>
              </div>

              <div className="pf-wiz-sparks">
                <div className="pf-wiz-sparks-head">
                  <h2>Need a spark?</h2>
                  <Button variant="text" className="pf-wiz-more" onClick={() => setSparkIndex((index) => index + 1)}>More ideas</Button>
                </div>
                <ul>
                  {sparks.map((line) => (
                    <li key={line}>
                      <button type="button" className="pf-wiz-spark" onClick={() => applySpark(line)}>{sparkText(line)}</button>
                    </li>
                  ))}
                </ul>
                <div className="pf-wiz-undo-slot" aria-live="polite">
                  {undo !== null ? (
                    <Button
                      variant="text"
                      className="pf-wiz-undo"
                      onClick={() => {
                        set("description", undo);
                        setUndo(null);
                      }}
                    >
                      Undo
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          {stepKey === "name" ? (
            <div className="pf-wiz-pane">
              <p className="pf-wiz-sub">A working title is fine. You can rename it any time.</p>
              <div className="pf-field">
                <label htmlFor={FIELD_ID.title} className="pf-sr">Project name</label>
                <Input
                  id={FIELD_ID.title}
                  className="pf-wiz-title"
                  type="text"
                  maxLength={PROJECT_TITLE_MAX}
                  placeholder="untitled"
                  value={draft.title}
                  onChange={(event) => set("title", event.target.value)}
                  aria-invalid={errors.title ? true : undefined}
                  aria-describedby="wiz-title-help wiz-title-error"
                />
                <div className="pf-wiz-meta">
                  <span className="pf-sr" id="wiz-title-help">Up to {PROJECT_TITLE_MAX} characters.</span>
                  <span className="pf-hint pf-wiz-count">{draft.title.length} / {PROJECT_TITLE_MAX}</span>
                </div>
                <InlineError className="pf-wiz-field-error" id="wiz-title-error">{errors.title}</InlineError>
              </div>
              <aside className="pf-wiz-draft" aria-label="Project preview">
                <ProjectPreviewCard title={draft.title} description={draft.description} track={draft.track} />
              </aside>
            </div>
          ) : null}

          <div className="pf-wiz-pane" hidden={stepKey !== "links"}>
            {kind === "hardware" ? (
              <>
                <p className="pf-wiz-sub">{CHECKLIST_COPY.hardwareIntro}</p>
                <div className="pf-wiz-build-files pf-paper">
                  <BuildChecklist items={hardwareChecklist()} label="Build files" />
                </div>
              </>
            ) : null}
            {/* The hardware introduction above already says nothing here is needed to create the project. */}
            {kind === "hardware" ? null : <p className="pf-wiz-sub pf-wiz-optional">You can skip this step and add these from the project page later. A source and a demo address are needed before you submit.</p>}
            <div className="pf-wiz-links">
              <div className="pf-field">
                <label htmlFor={FIELD_ID.repoUrl}>Source address</label>
                <Input
                  id={FIELD_ID.repoUrl}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://github.com/..."
                  value={draft.repoUrl}
                  onChange={(event) => set("repoUrl", event.target.value)}
                  onBlur={() => checkLinkOnBlur("repoUrl", "source link")}
                  aria-invalid={errors.repoUrl ? true : undefined}
                  aria-describedby="wiz-repo-url-error"
                />
                <InlineError className="pf-wiz-field-error" id="wiz-repo-url-error">{errors.repoUrl}</InlineError>
              </div>
              <div className="pf-field">
                <label htmlFor={FIELD_ID.demoUrl}>Demo address</label>
                <Input
                  id={FIELD_ID.demoUrl}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://..."
                  value={draft.demoUrl}
                  onChange={(event) => set("demoUrl", event.target.value)}
                  onBlur={() => checkLinkOnBlur("demoUrl", "demo link")}
                  aria-invalid={errors.demoUrl ? true : undefined}
                  aria-describedby="wiz-demo-url-error"
                />
                <InlineError className="pf-wiz-field-error" id="wiz-demo-url-error">{errors.demoUrl}</InlineError>
              </div>
            </div>
            {/* The connection panel is hidden for hardware. The step body is keyed by step, so it remounts on every step change. */}
            <div className="pf-wiz-hours-panel pf-paper" hidden={kind === "hardware"}>
              {showsWaitingRow(hackatime) ? <CodingHoursRow notice={hackatimeNotice} /> : <HackatimeProjects data={hackatime} notice={hackatimeNotice} picked={picked} onPick={pickHackatime} />}
            </div>
          </div>

          {stepKey === "check" ? (
            <div className="pf-wiz-pane pf-wiz-review">
              <div className="pf-wiz-draft pf-wiz-final">
                <ProjectPreviewCard title={draft.title} description={draft.description} track={draft.track} />
              </div>
              <dl className="pf-wiz-summary pf-wiz-addresses pf-paper">
                <div><dt>Source address</dt><dd className="pf-wiz-val">{draft.repoUrl.trim() || "Not added"}</dd></div>
                <div><dt>Demo address</dt><dd className="pf-wiz-val">{draft.demoUrl.trim() || "Not added"}</dd></div>
              </dl>
            </div>
          ) : null}

          {/* Errors without a field, and a request that failed. The wrapper takes focus after a failed request. */}
          <div ref={serverNote} tabIndex={-1} className="pf-wiz-server-note">
            {serverMessage ? <Callout tone="error" live className="pf-wiz-server pf-wiz-state-notice pf-paper">{serverMessage}</Callout> : null}
          </div>
        </div>
      </div>

      <p className="pf-sr" role="status">{pending || done ? "Creating project" : ""}</p>

      <div className="pf-wiz-footer">
        <div className="pf-wiz-bar">
          {step > 0 ? (
            <Button variant="ghost" className="pf-wiz-back" onClick={() => go(step - 1)}>{NEXT_ARROW}Back</Button>
          ) : (
            <span />
          )}
          {/* Next and Create are two different buttons with their own keys. If React reused one node and only changed its type,
              the click on Next at step 4 would turn into a submit while the browser was still handling it. */}
          {step < steps.length - 1 ? (
            // aria-disabled instead of disabled: the button stays focusable and a press says what is missing and moves focus to it.
            <Button
              key="next"
              variant="primary"
              onClick={next}
              aria-disabled={stepKey !== "links" && stepProblem(step, draft) !== null ? true : undefined}
              aria-describedby={stepKey === "track" && stepProblem(step, draft) ? "wiz-next-hint" : undefined}
            >
              {stepKey === "links" && !hasLinks ? "Skip" : "Next"}
              {NEXT_ARROW}
            </Button>
          ) : (
            <Button key="create" type="submit" variant="primary" loading={pending || done} loadingLabel="Creating project">
              Create project
            </Button>
          )}
        </div>
      </div>

      <PfModal open={leaving} onClose={() => setLeaving(false)} title="Leave without creating?" size="confirm" closeButton={false} initialFocus="button[data-stay]">
        <div className="pf-wiz-leave">
          <p>Leaving clears what you typed here. No project is made.</p>
          <div className="pf-wiz-leave-actions">
            <Button variant="primary" data-stay onClick={() => setLeaving(false)}>Stay</Button>
            <Button variant="text" onClick={leave}>Leave</Button>
          </div>
        </div>
      </PfModal>
    </form>
  );
}
