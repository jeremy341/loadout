"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { AccessibilityButton } from "@/app/_components/Accessibility";
import { TRACK_BUILDS } from "@/app/_components/home/tracks-data";
import { CoverArt } from "@/app/_components/platform/CoverArt";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { stageView } from "@/lib/platform/project-stage";
import { PROJECT_DESCRIPTION_MAX, PROJECT_TITLE_MAX, type ProjectField } from "@/lib/platform/projects";
import { SPARKS, sparkText } from "@/lib/platform/sparks";
import { EMPTY_DRAFT, stepProblem, type WizardDraft } from "@/lib/platform/wizard";
import "./create-pick.css";

// A proposal for the New project screen: four track cards fill the first view; the picked one stays on screen and becomes the project
// while its idea, name and links are written beside it. Creates nothing.

type TrackName = (typeof TRACK_BUILDS)[number]["name"];

// The starter ideas (lib/platform/sparks.ts) that fit each track. The first two are the notes on its card.
const IDEAS: Record<TrackName, readonly string[]> = {
  Tools: [SPARKS.software[7], SPARKS.software[1], SPARKS.software[11], SPARKS.software[8]].map(sparkText),
  Systems: [SPARKS.software[2], SPARKS.software[10], SPARKS.software[9], SPARKS.software[3]].map(sparkText),
  Compute: [SPARKS.software[4], SPARKS.software[5]].map(sparkText),
  Hardware: [SPARKS.hardware[7], SPARKS.hardware[2], SPARKS.hardware[0], SPARKS.hardware[3]].map(sparkText),
};
const ALL_IDEAS = Object.values(IDEAS).flat();
const isExample = (text: string) => ALL_IDEAS.includes(text);

// The drawings on each card: the track's own first and largest, then what stands around it.
const SCENES: Record<TrackName, readonly string[]> = {
  Tools: ["track-tools", "gear", "terminal"],
  Systems: ["track-systems", "storage", "storage", "storage"],
  Compute: ["track-compute"],
  Hardware: ["track-hardware", "probe", "board"],
};

// The segment bar of a project cover. A new project is a draft, which is its first segment.
const SEGMENTS = stageView("draft").steps;

// The three steps left after the track, by the wizard's step numbers, and the field each problem belongs to.
const STEPS_LEFT = [1, 2, 3] as const;
const FIELDS: Record<ProjectField, { id: string; label: string }> = {
  track: { id: "cpk-track", label: "Track" },
  description: { id: "cpk-idea", label: "Idea" },
  title: { id: "cpk-name", label: "Name" },
  repoUrl: { id: "cpk-source", label: "Source link" },
  demoUrl: { id: "cpk-demo", label: "Demo link" },
};

// The card moves from its place in the row to its place beside the fields. Without the browser feature, or with motion off, it is just there.
// `after` runs once the new view is in the page, and starts it from the top.
function moveCard(change: () => void, after: () => void) {
  const apply = () => {
    flushSync(change);
    window.scrollTo(0, 0);
    after();
  };
  const still = document.documentElement.dataset.motionPaused === "true" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || typeof document.startViewTransition !== "function") {
    apply();
    return;
  }
  // A move cut short by the next one rejects; the change itself has still been made.
  document.startViewTransition(apply).ready.catch(() => {});
}

function Scene({ track, initial = "" }: Readonly<{ track: TrackName; initial?: string }>) {
  return (
    <span className="cpk-scene" data-letter={initial ? "true" : undefined} aria-hidden="true">
      <span className="cpk-ground" />
      {initial ? <span className="cpk-letter">{initial}</span> : null}
      {SCENES[track].map((sprite, index) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={index} className="pf-cover-sticker cpk-sprite" data-at={index} src={`/loadout/sprites/${sprite}.png`} alt="" width={32} height={32} />
      ))}
    </span>
  );
}

function Segments({ lit }: Readonly<{ lit: boolean }>) {
  return (
    <span className="pf-cover-stage cpk-segments" aria-hidden="true">
      {SEGMENTS.map((step, index) => <i key={step.label} data-on={lit && index === 0 ? "true" : undefined} />)}
    </span>
  );
}

const shownLink = (url: string) => url.trim().replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

// The picked card, now the project: name, first letter, idea and links land on it as they are typed.
function ProjectCard({ draft, track }: Readonly<{ draft: WizardDraft; track: TrackName }>) {
  const title = draft.title.trim();
  const idea = draft.description.trim();
  const size = title.length > 34 ? "small" : title.length > 13 ? "mid" : "big";
  const links = [
    { label: "Source", sprite: "code", value: shownLink(draft.repoUrl) },
    { label: "Demo", sprite: "laptop", value: shownLink(draft.demoUrl) },
  ];
  return (
    <section className="cpk-card cpk-mine pf-paper" data-track={track.toLowerCase()} aria-label="Your project">
      <div className="cpk-art">
        <CoverArt track={null} title="" initial="" />
        <div className="cpk-head">
          <p className="cpk-title" data-size={size} data-empty={title ? undefined : "true"}>{title || "Untitled"}</p>
          <p className="cpk-tag"><b>{track}</b> <span>Draft</span></p>
        </div>
        <Scene track={track} initial={Array.from(title)[0]?.toUpperCase()} />
        <div className="cpk-kit">
          {idea ? <p className="cpk-note cpk-note-mine"><span>{idea}</span></p> : <p className="cpk-slot cpk-slot-idea pf-slot">Idea</p>}
          <ul className="cpk-slots">
            {links.map((link) => (
              <li className="cpk-slot pf-slot" data-filled={link.value ? "true" : undefined} key={link.label}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {link.value ? <img className="cpk-slot-icon" src={`/loadout/sprites/${link.sprite}.png`} alt="" width={32} height={32} /> : null}
                <span className="cpk-slot-text"><span>{link.label}</span>{link.value ? <b>{link.value}</b> : null}</span>
              </li>
            ))}
          </ul>
        </div>
        <Segments lit />
      </div>
    </section>
  );
}

export default function CreatePickScreen() {
  const [draft, setDraft] = useState<WizardDraft>(EMPTY_DRAFT);
  const [picking, setPicking] = useState(true);
  // The one card that carries over between the two views.
  const [carried, setCarried] = useState<TrackName | null>(null);
  const [checked, setChecked] = useState<Partial<Record<ProjectField, boolean>>>({});
  const [done, setDone] = useState(false);
  const cards = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const problems = STEPS_LEFT.flatMap((step) => stepProblem(step, draft) ?? []);
  const errorOf = (field: ProjectField) => (checked[field] ? problems.find((problem) => problem.field === field)?.message : undefined);
  const track = carried ?? TRACK_BUILDS[0].name;

  const set = (key: keyof WizardDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setDone(false);
  };
  const check = (field: ProjectField, value: string) => {
    if (value.trim()) setChecked((current) => ({ ...current, [field]: true }));
  };

  const pick = (name: TrackName, idea?: string) => {
    flushSync(() => setCarried(name));
    moveCard(() => {
      // Changing track swaps an example for the new card's note, or clears it. An idea the builder wrote always stays.
      setDraft((current) => ({ ...current, track: name, description: current.description === "" || isExample(current.description) ? (idea ?? "") : current.description }));
      setPicking(false);
      setDone(false);
    }, () => {
      // With a mouse the next empty field is ready to type in. On a phone that would raise the keyboard over the card.
      const fine = window.matchMedia("(pointer: fine)").matches;
      const target = fine ? document.getElementById(FIELDS[idea ? "title" : "description"].id) : heading.current;
      target?.focus({ preventScroll: true });
    });
  };

  const changeTrack = () => {
    moveCard(() => setPicking(true), () => cards.current?.querySelector<HTMLElement>("[data-carried] .cpk-take")?.focus({ preventScroll: true }));
  };

  const nextIdea = () => {
    const ideas = IDEAS[track];
    set("description", ideas[(ideas.indexOf(draft.description) + 1) % ideas.length]);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problems.length === 0) {
      setDone(true);
      return;
    }
    setChecked({ description: true, title: true, repoUrl: true, demoUrl: true });
    document.getElementById(FIELDS[problems[0].field].id)?.focus();
  };

  return (
    <FocusFrame>
      <div className="cpk" data-focus-width="creation" data-view={picking ? "pick" : "project"}>
        <header className="cpk-top">
          <Link className="cpk-close" href="/dashboard/projects" aria-label="Close">
            <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false"><path d="M4 4l12 12M16 4L4 16" /></svg>
          </Link>
          {picking ? <h1 className="cpk-h1">Pick a track</h1> : <Button onClick={changeTrack}>Change track</Button>}
          <AccessibilityButton className="pf-btn cpk-display" />
        </header>

        {picking ? (
          <ul className="cpk-row" ref={cards}>
            {TRACK_BUILDS.map((build) => {
              const key = build.name.toLowerCase();
              return (
                <li key={build.name} className="cpk-card cpk-pick pf-paper" data-track={key} data-carried={carried === build.name ? "true" : undefined}>
                  <div className="cpk-art">
                    <CoverArt track={null} title="" initial="" />
                    <div className="cpk-head">
                      <h2 className="cpk-name">
                        <button type="button" className="cpk-take" aria-describedby={`cpk-${key}-line`} onClick={() => pick(build.name)}>{build.name}</button>
                      </h2>
                      <p className="cpk-line" id={`cpk-${key}-line`}>{build.short}</p>
                    </div>
                    <Scene track={build.name} />
                    <div className="cpk-notes">
                      {IDEAS[build.name].slice(0, 2).map((idea) => (
                        <button type="button" className="cpk-note" key={idea} aria-label={`${build.name}: ${idea}`} onClick={() => pick(build.name, idea)}><span>{idea}</span></button>
                      ))}
                    </div>
                    <Segments lit />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="cpk-bench">
            <ProjectCard draft={draft} track={track} />
            <form className="cpk-form" aria-label="New project" noValidate onSubmit={submit}>
              <h1 className="cpk-h1" ref={heading} tabIndex={-1}>New {track} project</h1>

              <div className="cpk-idea">
                <Field id={FIELDS.description.id} label="Idea" error={errorOf("description")}>
                  <Textarea rows={4} maxLength={PROJECT_DESCRIPTION_MAX} value={draft.description} onChange={(event) => set("description", event.target.value)} onBlur={() => check("description", draft.description)} />
                </Field>
                {draft.description === "" || isExample(draft.description) ? (
                  <Button variant="text" className="cpk-spark" onClick={nextIdea}>{draft.description ? "Another idea" : "Give me an idea"}</Button>
                ) : draft.description.length >= PROJECT_DESCRIPTION_MAX - 100 ? (
                  <span className="cpk-count">{draft.description.length} / {PROJECT_DESCRIPTION_MAX}</span>
                ) : null}
              </div>

              <Field id={FIELDS.title.id} label="Name" className="cpk-named" error={errorOf("title")}>
                <Input type="text" autoComplete="off" maxLength={PROJECT_TITLE_MAX} value={draft.title} onChange={(event) => set("title", event.target.value)} />
              </Field>

              <div className="cpk-links">
                <Field id={FIELDS.repoUrl.id} label={<>Source link <span className="cpk-optional">optional</span></>} error={errorOf("repoUrl")}>
                  <Input type="text" inputMode="url" autoComplete="off" placeholder="https://github.com/..." value={draft.repoUrl} onChange={(event) => set("repoUrl", event.target.value)} onBlur={() => check("repoUrl", draft.repoUrl)} />
                </Field>
                <Field id={FIELDS.demoUrl.id} label={<>Demo link <span className="cpk-optional">optional</span></>} error={errorOf("demoUrl")}>
                  <Input type="text" inputMode="url" autoComplete="off" placeholder="https://..." value={draft.demoUrl} onChange={(event) => set("demoUrl", event.target.value)} onBlur={() => check("demoUrl", draft.demoUrl)} />
                </Field>
              </div>

              <div className="cpk-go">
                <Button type="submit" variant="primary" size="lg">Create project</Button>
                {problems.length > 0 ? (
                  <p className="cpk-missing">
                    <span>Still needed</span>
                    {problems.map(({ field }) => (
                      <Button key={field} variant="text" onClick={() => document.getElementById(FIELDS[field].id)?.focus()}>{FIELDS[field].label}</Button>
                    ))}
                  </p>
                ) : null}
                <p className="cpk-done" role="status">{done ? "Sample screen: nothing is saved." : null}</p>
              </div>
            </form>
          </div>
        )}
      </div>
    </FocusFrame>
  );
}
