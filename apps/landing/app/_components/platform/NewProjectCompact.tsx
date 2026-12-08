"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { showCreation } from "@/components/effects/creation/creation-store";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { InlineError } from "@/components/ui/InlineError";
import { SegmentedControl } from "@/components/ui/Tabs";
import { createProject, type FormState } from "@/lib/platform/actions";
import { checkLinkUrl } from "@/lib/platform/profile";
import { PROJECT_DESCRIPTION_MAX, PROJECT_TITLE_MAX, SOFTWARE_TRACKS, kindOfTrack, type ProjectKind } from "@/lib/platform/projects";
import { EMPTY_DRAFT, stepProblem, type WizardDraft } from "@/lib/platform/wizard";
import { rememberTrack, type RememberedChoice } from "@/lib/platform/wizard-memory";
import { PfModal } from "./PfModal";
import { ProjectPreviewCard } from "./ProjectPreviewCard";
import { TrackIcon } from "./TrackIcon";
import { HackatimeProjects } from "./HackatimeProjects";
import type { HackatimePanelData } from "@/lib/platform/hackatime/oauth-data";
import "./wizard.css";

const idle: FormState = { status: "idle" };
const FIELD_ID = { description: "wiz-description", title: "wiz-title", repoUrl: "wiz-repo-url", demoUrl: "wiz-demo-url" } as const;
type FieldKey = keyof typeof FIELD_ID | "track";

const KINDS = [
  { key: "software", label: <><span className="pf-wiz-choice-art pf-z-ornament" aria-hidden="true"><TrackIcon track="Tools" large /></span><span>Software</span></> },
  { key: "hardware", label: <><span className="pf-wiz-choice-art pf-z-ornament" aria-hidden="true"><TrackIcon track="Hardware" large /></span><span>Hardware</span></> },
];
const TRACKS = SOFTWARE_TRACKS.map((name) => ({ key: name, label: <><span className="pf-z-ornament" aria-hidden="true"><TrackIcon track={name} /></span><span>{name}</span></> }));
// The counter keeps one width (figure spaces fill the unused digits), so a hint never gains a line while someone is typing.
const count = (length: number, max: number) => `${String(length).padStart(String(max).length, " ")} / ${max}`;

type Errors = Partial<Record<FieldKey, string>>;
type SetDraftValue = (key: keyof WizardDraft, value: string) => void;
type CheckLink = (key: "repoUrl" | "demoUrl", label: string) => void;

const isSoftwareTrack = (track: string) => (SOFTWARE_TRACKS as readonly string[]).includes(track);
const kindOf = (track: string): ProjectKind | null => kindOfTrack(track) ?? (track === "" ? "software" : null);
const hasTyping = (draft: WizardDraft) => [draft.description, draft.title, draft.repoUrl, draft.demoUrl].some((value) => value.trim() !== "");

// The track a press on Software or Hardware leads to, or null to leave it as it is.
function trackForKind(key: string, current: string, choice: RememberedChoice): string | null {
  if (key === "hardware") return "Hardware";
  if (isSoftwareTrack(current)) return null;
  return choice.kind === "software" ? choice.track : "";
}

// One pass over every step, in order, keeping the first message for each field.
function findProblems(draft: WizardDraft, kind: ProjectKind | null) {
  const found: Errors = {};
  let first: FieldKey | null = null;
  for (const step of [0, 1, 2, 3]) {
    const problem = stepProblem(step, draft);
    if (!problem) continue;
    const field = problem.field as FieldKey;
    if (found[field]) continue;
    const askForTrack = [field === "track", kind === "software"].every(Boolean);
    found[field] = askForTrack ? "Pick a track." : problem.message;
    first ??= field;
  }
  return { found, first };
}

function focusField(key: FieldKey) {
  const target = key === "track" ? (document.querySelector<HTMLElement>("#wiz-track-group [role=radio]") ?? document.querySelector<HTMLElement>("#wiz-kind-group [role=radio]")) : document.getElementById(FIELD_ID[key]);
  target?.focus();
}

// The list above a long form: every error that is showing, each linking to its control. Focus stays on the first field.
function summaryOf(errors: Errors) {
  return (Object.keys(errors) as FieldKey[]).flatMap((key) => {
    const message = errors[key];
    return message ? [{ fieldId: key === "track" ? "wiz-track-group" : FIELD_ID[key], message }] : [];
  });
}

// The create action and its answer: a saved project opens its page; an error naming a field is shown at that field.
function useCreate(setErrors: Dispatch<SetStateAction<Errors>>) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [state, action, pending] = useActionState(async (previous: FormState, data: FormData) => {
    const result = await createProject(previous, data);
    if (result.status === "saved") {
      rememberTrack(String(data.get("track") ?? ""));
      // Plays over the page change below, so it never holds it back.
      showCreation(String(data.get("title") ?? ""));
    }
    return result;
  }, idle);

  useEffect(() => {
    if (state.status === "saved") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDone(true);
      router.push(state.href ?? "/dashboard/projects");
      return;
    }
    if (state.status !== "error") return;
    if (!state.field) return;
    const key = state.field as FieldKey;
    setErrors({ [key]: state.message });
    focusField(key);
  }, [state, router, setErrors]);

  const serverMessage = state.status === "error" ? (state.field ? null : state.message) : null;
  return { action, busy: [pending, done].includes(true), serverMessage };
}

// Everything typed on the page, its errors, and the checks that run before anything is sent.
function useDraft(choice: RememberedChoice) {
  const [draft, setDraft] = useState<WizardDraft>({ ...EMPTY_DRAFT, track: choice.track });
  const [errors, setErrors] = useState<Errors>({});
  const kind = kindOf(draft.track);

  const set: SetDraftValue = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };
  const pickKind = (key: string) => {
    const track = trackForKind(key, draft.track, choice);
    if (track !== null) set("track", track);
  };
  const checkLink: CheckLink = (key, label) => {
    const result = checkLinkUrl(draft[key], label);
    setErrors((current) => ({ ...current, [key]: result.ok ? undefined : result.message }));
  };
  // The first problem is shown at its field and takes focus; nothing is sent until there are none.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const { found, first } = findProblems(draft, kind);
    if (!first) return;
    event.preventDefault();
    setErrors(found);
    focusField(first);
  };

  return { draft, errors, setErrors, kind, set, pickKind, checkLink, onSubmit };
}

function Top({ dirty, onAskToLeave }: Readonly<{ dirty: boolean; onAskToLeave: () => void }>) {
  return (
    <div className="pf-wiz-top">
      <div>
        <h1 className="pf-wiz-h1 pf-z-title">New project</h1>
        <p className="pf-wiz-intro">Your next build starts here.</p>
      </div>
      <Link
        className="pf-wiz-close"
        aria-label="Close"
        href="/dashboard/projects"
        onClick={(event) => {
          if (!dirty) return;
          event.preventDefault();
          onAskToLeave();
        }}
      >
        <span aria-hidden="true">×</span>
      </Link>
    </div>
  );
}

function KindAndTrack({ kind, track, trackError, onKind, onTrack }: Readonly<{ kind: ProjectKind | null; track: string; trackError?: string; onKind: (key: string) => void; onTrack: (key: string) => void }>) {
  const hardware = kind === "hardware";
  return (
    <>
      <div className="pf-wiz-group" id="wiz-kind-group">
        <p className="pf-wiz-group-label" id="wiz-kind-label">Kind</p>
        <SegmentedControl className="ui-choice pf-wiz-kind-switch" label="Kind" items={KINDS} value={hardware ? "hardware" : "software"} onChange={onKind} />
      </div>
      {hardware ? null : (
        <div className="pf-wiz-group" id="wiz-track-group" aria-describedby={trackError ? "wiz-compact-track-error" : undefined}>
          <p className="pf-wiz-group-label" id="wiz-track-label">Track</p>
          <SegmentedControl className="ui-choice" label="Track" items={TRACKS} value={track} onChange={onTrack} />
          <InlineError id="wiz-compact-track-error">{trackError}</InlineError>
        </div>
      )}
    </>
  );
}

type FieldsProps = Readonly<{ draft: WizardDraft; errors: Errors; set: SetDraftValue }>;

function IdeaAndName({ draft, errors, set, hardware }: FieldsProps & Readonly<{ hardware: boolean }>) {
  return (
    <>
      <Field id={FIELD_ID.description} label="Your idea" hint={`At least 10 characters. ${count(draft.description.length, PROJECT_DESCRIPTION_MAX)}`} error={errors.description}>
        <Textarea
          name="description"
          rows={3}
          maxLength={PROJECT_DESCRIPTION_MAX}
          placeholder={hardware ? "A board that..." : "A command line tool that..."}
          value={draft.description}
          onChange={(event) => set("description", event.target.value)}
        />
      </Field>

      <Field id={FIELD_ID.title} label="Project name" hint={`A working title is fine. ${count(draft.title.length, PROJECT_TITLE_MAX)}`} error={errors.title}>
        <Input name="title" type="text" maxLength={PROJECT_TITLE_MAX} placeholder="untitled" value={draft.title} onChange={(event) => set("title", event.target.value)} />
      </Field>
    </>
  );
}

function Links({ draft, errors, set, checkLink }: FieldsProps & Readonly<{ checkLink: CheckLink }>) {
  return (
    <div className="pf-wiz-links">
      <Field id={FIELD_ID.repoUrl} label="Source address (optional)" error={errors.repoUrl}>
        <Input
          name="repoUrl"
          type="text"
          inputMode="url"
          autoComplete="off"
          placeholder="https://github.com/..."
          value={draft.repoUrl}
          onChange={(event) => set("repoUrl", event.target.value)}
          onBlur={() => checkLink("repoUrl", "source link")}
        />
      </Field>
      <Field id={FIELD_ID.demoUrl} label="Demo address (optional)" error={errors.demoUrl}>
        <Input
          name="demoUrl"
          type="text"
          inputMode="url"
          autoComplete="off"
          placeholder="https://..."
          value={draft.demoUrl}
          onChange={(event) => set("demoUrl", event.target.value)}
          onBlur={() => checkLink("demoUrl", "demo link")}
        />
      </Field>
    </div>
  );
}

function PublicNote({ hardware }: Readonly<{ hardware: boolean }>) {
  return (
    <p className="pf-wiz-public">
      Every project is public, including drafts and journals. Do not put personal details in them.
      {hardware ? " Hardware projects use a Lapse recording. You will link it in your journal entry." : ""}
    </p>
  );
}

function Preview({ draft }: Readonly<{ draft: WizardDraft }>) {
  return (
    <aside className="pf-wiz-draft" aria-label="Project preview">
      <h2 className="pf-z-heading">Your project</h2>
      <ProjectPreviewCard title={draft.title} description={draft.description} track={draft.track} />
      <p className="pf-wiz-preview-note">Nothing is created until you choose Create project.</p>
    </aside>
  );
}

function CreateBar({ serverMessage, busy }: Readonly<{ serverMessage: string | null | undefined; busy: boolean }>) {
  return (
    <div className="pf-wiz-footer">
      {serverMessage ? <Callout tone="error" live className="pf-wiz-server">{serverMessage}</Callout> : null}
      <div className="pf-wiz-bar">
        <span />
        <Button type="submit" variant="primary" loading={busy} loadingLabel="Creating">
          Create project
        </Button>
      </div>
    </div>
  );
}

function LeaveDialog({ open, onStay }: Readonly<{ open: boolean; onStay: () => void }>) {
  const router = useRouter();
  return (
    <PfModal open={open} onClose={onStay} title="Leave without creating?" size="confirm" closeButton={false} initialFocus="button[data-stay]">
      <div className="pf-wiz-leave">
        <p>Leave without creating? Nothing is saved.</p>
        <div className="pf-wiz-leave-actions">
          <Button data-stay onClick={onStay}>Stay</Button>
          <Button variant="primary" onClick={() => router.push("/dashboard/projects")}>Leave</Button>
        </div>
      </div>
    </PfModal>
  );
}

export function NewProjectCompact({
  choice,
  hackatime,
  hackatimeNotice,
}: Readonly<{ choice: RememberedChoice; hackatime: HackatimePanelData; hackatimeNotice?: string | null }>) {
  const { draft, errors, setErrors, kind, set, pickKind, checkLink, onSubmit } = useDraft(choice);
  const { action, busy, serverMessage } = useCreate(setErrors);
  const [leaving, setLeaving] = useState(false);
  const hardware = kind === "hardware";

  return (
    <form className="pf-wiz pf-wiz-compact" data-focus-width="creation" action={action} noValidate onSubmit={onSubmit}>
      <FormErrorSummary errors={summaryOf(errors)} focusOnShow={false} />
      <input type="hidden" name="track" value={draft.track} />
      <Top dirty={hasTyping(draft)} onAskToLeave={() => setLeaving(true)} />

      <div className="pf-wiz-workspace">
        <div className="pf-wiz-compact-body pf-paper" data-testid="wizard-compact">
          <KindAndTrack kind={kind} track={draft.track} trackError={errors.track} onKind={pickKind} onTrack={(key) => set("track", key)} />
          <IdeaAndName draft={draft} errors={errors} set={set} hardware={hardware} />
          <Links draft={draft} errors={errors} set={set} checkLink={checkLink} />
          <div hidden={hardware}>
            <HackatimeProjects data={hackatime} notice={hackatimeNotice} />
          </div>
          <PublicNote hardware={hardware} />
        </div>
        <Preview draft={draft} />
        <CreateBar serverMessage={serverMessage} busy={busy} />
      </div>

      <LeaveDialog open={leaving} onStay={() => setLeaving(false)} />
    </form>
  );
}
