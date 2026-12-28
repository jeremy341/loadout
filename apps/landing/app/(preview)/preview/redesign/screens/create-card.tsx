"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AccessibilityButton } from "@/app/_components/Accessibility";
import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { PixelSprite } from "@/app/_components/platform/PixelSprite";
import { ProjectCover } from "@/app/_components/platform/ProjectCover";
import { TrackIcon } from "@/app/_components/platform/TrackIcon";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/InlineError";
import { Status } from "@/components/ui/Status";
import { PROJECT_DESCRIPTION_MAX, PROJECT_TITLE_MAX, type ProjectField } from "@/lib/platform/projects";
import { SPARKS, sparkText } from "@/lib/platform/sparks";
import { EMPTY_DRAFT, stepProblem, type WizardDraft } from "@/lib/platform/wizard";
import "./create-card.css";

// New project, as one big project card that is filled in where it will be read: the track's sprite is taken out of its slot and put
// on the cover, the name is typed where the card's title is, the idea where its description is. A proposal with nothing behind it.

const NO_HOURS = { approved: 0, pending: 0 };
const COUNT_FROM = 400;

// The starter ideas that suit each track, by their place in the shared pools (lib/platform/sparks.ts).
const IDEAS: Record<string, readonly string[]> = {
  Tools: [0, 1, 7, 8, 11].map((at) => SPARKS.software[at]),
  Systems: [2, 3, 9, 10, 6].map((at) => SPARKS.software[at]),
  Compute: [4, 5].map((at) => SPARKS.software[at]),
  Hardware: SPARKS.hardware,
};

const LINKS = [
  { key: "repoUrl", label: "Source", sprite: "code", placeholder: "https://github.com/..." },
  { key: "demoUrl", label: "Demo", sprite: "laptop", placeholder: "https://..." },
] as const;

// What happens to the card once it exists, marked in the depth a project is measured in: one metre for each approved hour.
const AFTER = [
  { depth: "0 M", text: "Draft on your Projects page" },
  { depth: null, text: "Log your sessions" },
  { depth: null, text: "Ship it for review" },
  { depth: "1 M", text: "Your first approved hour" },
] as const;

const FIELD_ID: Record<ProjectField, string> = {
  track: "cc-track-tools",
  title: "cc-title",
  description: "cc-idea",
  repoUrl: "cc-repoUrl",
  demoUrl: "cc-demoUrl",
};

type Problems = Partial<Record<ProjectField, string>>;

// Every rule that still stops the project, from the wizard's own checks. The links share one check that stops at the first bad
// address, so each is asked about on its own.
function problemsOf(draft: WizardDraft): Problems {
  const found = [
    stepProblem(0, draft),
    stepProblem(1, draft),
    stepProblem(2, draft),
    stepProblem(3, { ...draft, demoUrl: "" }),
    stepProblem(3, { ...draft, repoUrl: "" }),
  ];
  return Object.fromEntries(found.flatMap((problem) => (problem ? [[problem.field, problem.message]] : [])));
}

// "Needs a track, a name and an idea", in the order they stand on the card.
function needsLine(problems: Problems, draft: WizardDraft): string {
  const needs = [
    problems.track ? "a track" : "",
    problems.title ? "a name" : "",
    problems.description ? (draft.description.trim() ? "a longer idea" : "an idea") : "",
    problems.repoUrl ? "a working source link" : "",
    problems.demoUrl ? "a working demo link" : "",
  ].filter(Boolean);
  if (needs.length === 0) return "";
  const last = needs[needs.length - 1];
  return `Needs ${needs.length === 1 ? last : `${needs.slice(0, -1).join(", ")} and ${last}`}`;
}

function CreateCard() {
  const [draft, setDraft] = useState<WizardDraft>(EMPTY_DRAFT);
  // Fields the builder has left or tried to send. Only these say what is wrong with them.
  const [checked, setChecked] = useState<Partial<Record<ProjectField, boolean>>>({});
  // The title the cover art is drawn from. It follows the field when typing stops, so the sticker does not jump at every key.
  const [settledTitle, setSettledTitle] = useState("");
  const [idea, setIdea] = useState(0);
  const [sent, setSent] = useState(false);
  const ideaBox = useRef<HTMLTextAreaElement>(null);

  const problems = problemsOf(draft);
  const needs = needsLine(problems, draft);
  const shown = (field: ProjectField) => (checked[field] ? problems[field] : undefined);
  const ideas = IDEAS[draft.track] ?? [];
  const example = ideas.length > 0 ? sparkText(ideas[idea % ideas.length]) : null;
  const initial = Array.from(draft.title.trim())[0]?.toUpperCase() ?? "";
  const trackKey = draft.track ? draft.track.toLowerCase() : undefined;

  const set = (field: ProjectField, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setChecked((current) => ({ ...current, [field]: false }));
    setSent(false);
  };
  // An empty field is not a mistake until Create is pressed.
  const leave = (field: ProjectField) => {
    if (draft[field].trim()) setChecked((current) => ({ ...current, [field]: true }));
  };

  const takeIdea = () => {
    if (!example) return;
    set("description", example);
    ideaBox.current?.focus();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked({ track: true, title: true, description: true, repoUrl: true, demoUrl: true });
    const first = (["track", "title", "description", "repoUrl", "demoUrl"] as const).find((field) => problems[field]);
    if (first) document.getElementById(FIELD_ID[first])?.focus();
    setSent(!first);
  };

  // A name is one line of text that may wrap, so Enter goes on to the idea.
  const onTitleKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    ideaBox.current?.focus();
  };

  return (
    <form className="pf-cc" aria-labelledby="cc-heading" noValidate onSubmit={submit}>
      <header className="pf-cc-head">
        <div className="pf-cc-tools">
          <Link className="pf-cc-back" href="/dashboard/projects">← Projects</Link>
          <AccessibilityButton className="pf-cc-display" />
        </div>
        <h1 className="pf-cc-h1 pf-z-title" id="cc-heading">New project</h1>
      </header>

      <div className="pf-cc-card" data-track={trackKey}>
        {/* The sheets lie behind the fields, not around them, so typing never redraws their shadow. */}
        <span className="pf-cc-sheet pf-cc-under pf-paper" aria-hidden="true" />
        <span className="pf-cc-sheet pf-paper" aria-hidden="true" />

        <div className="pf-cc-cover">
          <div className="pf-cc-art" aria-hidden="true">
            <ProjectCover key={draft.track} status="draft" track={draft.track || null} hours={NO_HOURS} depth={false} badges={false} title={settledTitle} initial={initial} />
            {initial ? null : <span className="pf-cc-ghost pf-cc-ghost-letter" />}
            {draft.track ? null : <span className="pf-cc-ghost pf-cc-ghost-sticker" data-missing={shown("track") ? "true" : undefined} />}
          </div>
          <div className="pf-cc-slots" role="radiogroup" aria-label="Track" aria-required="true" aria-describedby="cc-track-error">
            {TRACK_BUILDS.map((build) => {
              const key = build.name.toLowerCase();
              return (
                <label className="pf-cc-slot" data-track={key} key={build.name}>
                  <input
                    type="radio"
                    id={`cc-track-${key}`}
                    name="track"
                    value={build.name}
                    aria-label={build.name}
                    aria-describedby={`cc-track-${key}-text`}
                    checked={draft.track === build.name}
                    onChange={() => {
                      set("track", build.name);
                      setIdea(0);
                    }}
                  />
                  <span className="pf-cc-slot-art" aria-hidden="true"><TrackIcon track={build.name} /></span>
                  <span className="pf-cc-slot-words" aria-hidden="true">
                    <span className="pf-cc-slot-name">{build.name}</span>
                    <span className="pf-cc-slot-tag">{build.tag}</span>
                  </span>
                  <span className="pf-sr" id={`cc-track-${key}-text`}>{build.text}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="pf-cc-body">
          <div className="pf-cc-grow pf-cc-title" data-value={draft.title} data-long={draft.title.length > 24 ? "true" : undefined}>
            <textarea
              id="cc-title"
              name="title"
              rows={1}
              maxLength={PROJECT_TITLE_MAX}
              aria-label="Name"
              aria-required="true"
              placeholder="Name it"
              autoComplete="off"
              value={draft.title}
              onChange={(event) => set("title", event.target.value.replace(/[\r\n]+/g, " "))}
              onKeyDown={onTitleKey}
              onBlur={() => setSettledTitle(draft.title.trim())}
              aria-invalid={shown("title") ? true : undefined}
              aria-describedby="cc-title-error"
            />
          </div>
          <InlineError id="cc-title-error">{shown("title")}</InlineError>

          <div className="pf-cc-meta">
            <Status status="draft" />
            {draft.track ? <span className="pf-cc-track">{draft.track}</span> : null}
            <InlineError id="cc-track-error">{shown("track")}</InlineError>
          </div>

          <div className="pf-cc-grow pf-cc-idea" data-value={draft.description || example || ""}>
            <textarea
              id="cc-idea"
              ref={ideaBox}
              name="description"
              rows={1}
              maxLength={PROJECT_DESCRIPTION_MAX}
              aria-label="Idea"
              aria-required="true"
              placeholder={example ?? "What will it do?"}
              value={draft.description}
              onChange={(event) => set("description", event.target.value)}
              onBlur={() => leave("description")}
              aria-invalid={shown("description") ? true : undefined}
              aria-describedby="cc-idea-error"
            />
          </div>
          <div className="pf-cc-under-idea">
            {example && !draft.description ? (
              <>
                <Button variant="text" onClick={takeIdea}>Use this idea</Button>
                <Button variant="text" onClick={() => setIdea((at) => at + 1)}>Another idea</Button>
              </>
            ) : null}
            <InlineError id="cc-idea-error">{shown("description")}</InlineError>
            {draft.description.length >= COUNT_FROM ? <span className="pf-cc-count">{draft.description.length} / {PROJECT_DESCRIPTION_MAX}</span> : null}
          </div>

          <div className="pf-cc-links">
            {LINKS.map((link) => (
              <div className="pf-cc-link" key={link.key}>
                <label className="pf-cc-link-slot pf-slot" data-filled={draft[link.key].trim() ? "true" : undefined}>
                  <PixelSprite name={link.sprite} />
                  <span className="pf-cc-link-words">
                    <span className="pf-cc-link-name">{link.label} <span>optional</span></span>
                    <input
                      id={`cc-${link.key}`}
                      name={link.key}
                      type="text"
                      inputMode="url"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={link.placeholder}
                      value={draft[link.key]}
                      onChange={(event) => set(link.key, event.target.value)}
                      onBlur={() => leave(link.key)}
                      aria-invalid={shown(link.key) ? true : undefined}
                      aria-describedby={`cc-${link.key}-error`}
                    />
                  </span>
                </label>
                <InlineError id={`cc-${link.key}-error`}>{shown(link.key)}</InlineError>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ol className="pf-cc-after" aria-label="After you create it">
        {AFTER.map((mark) => (
          <li key={mark.text}>
            {mark.depth ? <span className="pf-cc-depth">{mark.depth}</span> : null}
            <span>{mark.text}</span>
          </li>
        ))}
      </ol>

      <div className="pf-cc-action">
        <p className="pf-cc-needs" role="status">{sent ? "Sample screen: nothing is saved." : needs}</p>
        <Button type="submit" variant="primary" size="lg">Create project</Button>
      </div>
    </form>
  );
}

export default function CreateCardScreen() {
  return (
    <FocusFrame>
      <CreateCard />
    </FocusFrame>
  );
}
