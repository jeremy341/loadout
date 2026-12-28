"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { PixelSprite } from "@/app/_components/platform/PixelSprite";
import { TrackIcon } from "@/app/_components/platform/TrackIcon";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/InlineError";
import { kindOfTrack, PROJECT_DESCRIPTION_MAX, PROJECT_TITLE_MAX, type ProjectField } from "@/lib/platform/projects";
import { SPARKS, sparkGroup, sparkPage, sparkText } from "@/lib/platform/sparks";
import { EMPTY_DRAFT, stepProblem, type WizardDraft } from "@/lib/platform/wizard";
import "./create-shaft.css";

// New project as a mine shaft, in the homepage's language: one page, each thing to fill in is a level further down, and the cart rides
// to the first level that still needs something. The floor holds Create project; it sticks to the bottom of the window until the page
// reaches it, so the action is always in sight. A proposal: nothing is saved.

const LEVELS = ["Track", "Idea", "Name", "Links"] as const;
const FLOOR = LEVELS.length;
const FIELD_ID: Record<ProjectField, string> = {
  track: "csh-track-tools",
  description: "csh-idea",
  title: "csh-name",
  repoUrl: "csh-repo",
  demoUrl: "csh-demo",
};
// The same 12-unit tick the order rail uses.
const TICK = "M1 5h2v2h2V5h2V3h2V1h2v3H9v2H7v2H5v2H3V8H1z";

const depthOf = (index: number) => `−${(index + 1) * 10} M`;

function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.motionPaused !== "true";
}

function jumpTo(field: ProjectField) {
  const target = document.getElementById(FIELD_ID[field]);
  target?.focus({ preventScroll: true });
  target?.closest(".csh-level")?.scrollIntoView({ block: "start", behavior: motionAllowed() ? "smooth" : "auto" });
}

type LevelState = "done" | "current" | "ahead";

function Level({ index, state, title, titleFor, note, children }: Readonly<{ index: number; state: LevelState; title: string; titleFor?: string; note?: ReactNode; children: ReactNode }>) {
  return (
    <section className="csh-level" data-level={LEVELS[index].toLowerCase()} data-state={state} aria-labelledby={`csh-h-${index}`}>
      <div className="csh-head">
        <b className="csh-depth" data-dock={index} aria-hidden="true">{depthOf(index)}</b>
        <h2 className="csh-title" id={`csh-h-${index}`}>{titleFor ? <label htmlFor={titleFor}>{title}</label> : title}</h2>
        {note}
      </div>
      <div className="csh-room">{children}</div>
    </section>
  );
}

// The winding tower over the shaft, on a 22 by 18 pixel grid.
function Headframe() {
  return (
    <svg className="csh-tower" viewBox="0 0 22 18" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path className="csh-tower-frame" d="M7 8h2v2H7zM5 10h3v2H5zM3 12h3v2H3zM1 14h3v2H1zM0 16h2v2H0zM13 8h2v2h-2zM14 10h3v2h-3zM16 12h3v2h-3zM18 14h3v2h-3zM20 16h2v2h-2zM6 11h10v1H6zM3 14h16v1H3zM10.75 8h.5v10h-.5z" />
      <path className="csh-tower-wheel" d="M9 0h4v1H9zM8 1h1v1H8zM13 1h1v1h-1zM7 2h1v4H7zM14 2h1v4h-1zM8 6h1v1H8zM13 6h1v1h-1zM9 7h4v1H9zM10 3h2v2h-2z" />
    </svg>
  );
}

export default function CreateShaftScreen() {
  const [draft, setDraft] = useState<WizardDraft>(EMPTY_DRAFT);
  // Levels whose message may show: left with something wrong in them, or refused by Create project.
  const [checked, setChecked] = useState<Readonly<Record<string, boolean>>>({});
  const [sparkIndex, setSparkIndex] = useState(0);
  const [undo, setUndo] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const mine = useRef<HTMLDivElement>(null);
  const shaft = useRef<HTMLDivElement>(null);

  const problems = LEVELS.map((_, index) => stepProblem(index, draft));
  const waiting = problems.findIndex((problem) => problem !== null);
  const at = waiting === -1 ? FLOOR : waiting;
  const ready = at === FLOOR;
  const track = TRACK_BUILDS.find((build) => build.name === draft.track);
  const sparks = sparkPage(SPARKS[sparkGroup(draft.track)], sparkIndex);
  const linked = draft.repoUrl.trim() !== "" || draft.demoUrl.trim() !== "";

  // The cart stands at the foot of its level's numeral, or on the floor. The place is written to a CSS variable, so riding down is one
  // transform and typing never measures anything.
  useEffect(() => {
    const box = mine.current;
    if (!box) return;
    const place = () => {
      const dock = box.querySelector(`[data-dock="${at}"]`);
      const y = dock ? dock.getBoundingClientRect().bottom - box.getBoundingClientRect().top : box.clientHeight;
      shaft.current?.style.setProperty("--csh-y", `${Math.round(y)}px`);
    };
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, [at]);

  const stateOf = (index: number): LevelState => {
    if (index === at) return "current";
    if (problems[index] || (LEVELS[index] === "Links" && !linked)) return "ahead";
    return "done";
  };

  const set = (key: keyof WizardDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setSent(false);
  };
  const check = (field: ProjectField) => setChecked((current) => (current[field] ? current : { ...current, [field]: true }));
  // An empty field that was only passed through is not an error yet.
  const checkTyped = (field: ProjectField) => {
    if (draft[field].trim()) check(field);
  };
  const errorOf = (field: ProjectField) => {
    if (!checked[field]) return undefined;
    // The links level reports one problem at a time, so the second address is looked at with the first one left out.
    const looked = field === "demoUrl" ? { ...draft, repoUrl: "" } : draft;
    const problem = stepProblem(field === "track" ? 0 : field === "description" ? 1 : field === "title" ? 2 : 3, looked);
    return problem?.field === field ? problem.message : undefined;
  };

  const pickTrack = (name: string) => {
    if (sparkGroup(name) !== sparkGroup(draft.track)) setSparkIndex(0);
    set("track", name);
  };

  const takeSpark = (line: string) => {
    setUndo(draft.description.trim() ? draft.description : null);
    set("description", sparkText(line));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const first = problems.find((problem) => problem !== null);
    if (first) {
      setChecked({ track: true, description: true, title: true, repoUrl: true, demoUrl: true });
      jumpTo(first.field);
      return;
    }
    setSent(true);
  };

  // Enter in a one-line field goes down to the next one and never creates the project by accident.
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    const { id, type } = event.target;
    if (type === "radio") jumpTo("description");
    else if (id === FIELD_ID.title) jumpTo("repoUrl");
    else if (id === FIELD_ID.repoUrl) document.getElementById(FIELD_ID.demoUrl)?.focus();
    else document.getElementById("csh-create")?.focus();
  };

  const missing = problems.flatMap((problem, index) => (problem ? [{ label: LEVELS[index], field: problem.field }] : []));
  const [trackError, ideaError, nameError] = [errorOf("track"), errorOf("description"), errorOf("title")];

  return (
    <FocusFrame>
      <form className="csh" aria-label="New project" data-track={track?.name.toLowerCase()} noValidate onSubmit={submit} onKeyDown={onKeyDown}>
        <header className="csh-surface">
          <div className="csh-surface-name">
            <Link className="csh-close" href="/dashboard/projects" aria-label="Close">
              <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false">
                <path d="M4 4l12 12M16 4L4 16" />
              </svg>
            </Link>
            <h1 className="csh-h1">New project</h1>
          </div>
          <Headframe />
        </header>

        <div className="csh-mine" ref={mine}>
          <div className="csh-shaft" ref={shaft} aria-hidden="true">
            <span className="csh-guide" />
            <span className="csh-ride">
              <span className="csh-hoist" />
              <PixelSprite className="csh-cart" name={ready ? "ore-cart-loaded" : "ore-cart"} />
            </span>
          </div>

          <div className="csh-ground" aria-hidden="true" />

          <Level
            index={0}
            state={stateOf(0)}
            title="Pick your track"
            note={trackError
              ? <InlineError id="csh-track-error">{trackError}</InlineError>
              : track ? <p className="csh-note">{track.short}</p> : null}
          >
            <div className="csh-stairs" role="radiogroup" aria-labelledby="csh-h-0" aria-required="true" aria-describedby={trackError ? "csh-track-error" : undefined}>
              {TRACK_BUILDS.map((build) => (
                <label className="csh-step" data-track={build.name.toLowerCase()} key={build.name}>
                  <input
                    className="pf-sr"
                    id={`csh-track-${build.name.toLowerCase()}`}
                    type="radio"
                    name="track"
                    value={build.name}
                    aria-label={build.name}
                    aria-describedby={`csh-track-${build.name.toLowerCase()}-eg`}
                    checked={draft.track === build.name}
                    onChange={() => pickTrack(build.name)}
                  />
                  <span className="csh-alcove"><TrackIcon track={build.name} /></span>
                  <span className="csh-rock">
                    <span className="csh-step-name">
                      {build.name}
                      <svg className="csh-tick" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path d={TICK} /></svg>
                    </span>
                    <span className="csh-step-tag" aria-hidden="true">{build.tag}</span>
                    <span className="pf-sr" id={`csh-track-${build.name.toLowerCase()}-eg`}>{build.short}</span>
                  </span>
                </label>
              ))}
            </div>
          </Level>
          <div className="csh-ledge" data-lit={!problems[0] || undefined} aria-hidden="true" />

          <Level index={1} state={stateOf(1)} title="What’s the idea?" titleFor={FIELD_ID.description}>
            <div className="csh-idea">
              <div className="csh-sheet pf-paper">
                <textarea
                  className="csh-writing"
                  id={FIELD_ID.description}
                  name="description"
                  rows={5}
                  required
                  maxLength={PROJECT_DESCRIPTION_MAX}
                  placeholder={kindOfTrack(draft.track) === "hardware" ? "A board that..." : "A command line tool that..."}
                  value={draft.description}
                  onChange={(event) => {
                    set("description", event.target.value);
                    setUndo(null);
                  }}
                  onBlur={() => checkTyped("description")}
                  aria-invalid={ideaError ? true : undefined}
                  aria-describedby={ideaError ? "csh-idea-error" : undefined}
                />
                <div className="csh-sheet-foot">
                  <InlineError id="csh-idea-error">{ideaError}</InlineError>
                  <span className="csh-count">{draft.description.length} / {PROJECT_DESCRIPTION_MAX}</span>
                </div>
              </div>
              <div className="csh-sparks">
                <div className="csh-sparks-head">
                  <h3>Need a spark?</h3>
                  {undo === null ? null : (
                    <Button
                      variant="text"
                      onClick={() => {
                        set("description", undo);
                        setUndo(null);
                      }}
                    >
                      Undo
                    </Button>
                  )}
                  <Button variant="text" onClick={() => setSparkIndex((index) => index + 1)}>More ideas</Button>
                </div>
                <ul>
                  {sparks.map((line) => (
                    <li key={line}><button type="button" className="csh-spark" onClick={() => takeSpark(line)}>{sparkText(line)}</button></li>
                  ))}
                </ul>
              </div>
            </div>
          </Level>
          <div className="csh-ledge" data-lit={!problems[1] || undefined} aria-hidden="true" />

          <Level index={2} state={stateOf(2)} title="Name it" titleFor={FIELD_ID.title}>
            <div className="csh-sign">
              <input
                className="csh-name"
                id={FIELD_ID.title}
                name="title"
                type="text"
                required
                autoComplete="off"
                maxLength={PROJECT_TITLE_MAX}
                placeholder="untitled"
                value={draft.title}
                onChange={(event) => set("title", event.target.value)}
                onBlur={() => checkTyped("title")}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? "csh-name-error" : undefined}
              />
              {track ? <TrackIcon track={track.name} large /> : null}
            </div>
            <InlineError id="csh-name-error">{nameError}</InlineError>
          </Level>
          <div className="csh-ledge" data-lit={!problems[2] || undefined} aria-hidden="true" />

          <Level index={3} state={stateOf(3)} title="Link it up" note={<p className="csh-note">Optional</p>}>
            <div className="csh-links">
              {([["repoUrl", "Source link", "https://github.com/..."], ["demoUrl", "Demo link", "https://..."]] as const).map(([field, label, placeholder]) => {
                const error = errorOf(field);
                return (
                  <div className="csh-link" key={field}>
                    <label htmlFor={FIELD_ID[field]}>{label}</label>
                    <input
                      className="csh-url"
                      id={FIELD_ID[field]}
                      name={field}
                      type="text"
                      inputMode="url"
                      autoComplete="off"
                      placeholder={placeholder}
                      value={draft[field]}
                      onChange={(event) => set(field, event.target.value)}
                      onBlur={() => checkTyped(field)}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${FIELD_ID[field]}-error` : undefined}
                    />
                    <InlineError id={`${FIELD_ID[field]}-error`}>{error}</InlineError>
                  </div>
                );
              })}
            </div>
          </Level>
        </div>

        <div className="csh-floor" data-ready={ready || undefined}>
          <b className="csh-depth" aria-hidden="true">{depthOf(FLOOR)}</b>
          <div className="csh-floor-act">
            <Button id="csh-create" type="submit" variant="primary" size="lg">Create project</Button>
            {ready ? (
              <p className="csh-floor-say" hidden={sent}><span className="csh-floor-name">{draft.title.trim()}</span></p>
            ) : (
              <div className="csh-floor-say">
                <span>Still missing</span>
                <ul>
                  {missing.map(({ label, field }) => (
                    <li key={field}>
                      <Button
                        variant="text"
                        onClick={() => {
                          check(field);
                          jumpTo(field);
                        }}
                      >
                        {label === "Links" ? "A working link" : label}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="csh-floor-sent" role="status">{sent ? "Sample screen: nothing is saved." : null}</p>
          </div>
        </div>
        <div className="csh-bedrock" aria-hidden="true" />
      </form>
    </FocusFrame>
  );
}
