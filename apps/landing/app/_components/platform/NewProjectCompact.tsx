"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, type FormEvent } from "react";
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

export function NewProjectCompact({ choice }: Readonly<{ choice: RememberedChoice }>) {
  const router = useRouter();
  const [draft, setDraft] = useState<WizardDraft>({ ...EMPTY_DRAFT, track: choice.track });
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);
  const [state, action, pending] = useActionState(async (previous: FormState, data: FormData) => {
    const result = await createProject(previous, data);
    if (result.status === "saved") rememberTrack(String(data.get("track") ?? ""));
    return result;
  }, idle);

  const kind: ProjectKind | null = kindOfTrack(draft.track) ?? (draft.track === "" ? "software" : null);
  const dirty = draft.description.trim() !== "" || draft.title.trim() !== "" || draft.repoUrl.trim() !== "" || draft.demoUrl.trim() !== "";

  const focusField = (key: FieldKey) => {
    const target = key === "track" ? (document.querySelector<HTMLElement>("#wiz-track-group [role=radio]") ?? document.querySelector<HTMLElement>("#wiz-kind-group [role=radio]")) : document.getElementById(FIELD_ID[key]);
    target?.focus();
  };

  // The server's answer: a saved project opens its page; an error naming a field is shown at that field.
  useEffect(() => {
    if (state.status === "saved") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDone(true);
      router.push(state.href ?? "/dashboard/projects");
    } else if (state.status === "error" && state.field) {
      const key = state.field as FieldKey;
      setErrors({ [key]: state.message });
      focusField(key);
    }
  }, [state, router]);

  const set = (key: keyof WizardDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  const pickKind = (key: string) => {
    if (key === "hardware") set("track", "Hardware");
    else if (!(SOFTWARE_TRACKS as readonly string[]).includes(draft.track)) set("track", choice.kind === "software" ? choice.track : "");
  };

  const checkLink = (key: "repoUrl" | "demoUrl", label: string) => {
    const result = checkLinkUrl(draft[key], label);
    setErrors((current) => ({ ...current, [key]: result.ok ? undefined : result.message }));
  };

  // One pass over every step, in order. The first problem is shown at its field and takes focus; nothing is sent until there are none.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    const found: Partial<Record<FieldKey, string>> = {};
    let first: FieldKey | null = null;
    for (const step of [0, 1, 2, 3]) {
      const problem = stepProblem(step, draft);
      if (problem && !found[problem.field as FieldKey]) {
        found[problem.field as FieldKey] = problem.field === "track" && kind === "software" ? "Pick a track." : problem.message;
        first ??= problem.field as FieldKey;
      }
    }
    if (!first) return;
    event.preventDefault();
    setErrors(found);
    focusField(first);
  };

  const leave = () => router.push("/dashboard/projects");
  const serverMessage = state.status === "error" && !state.field ? state.message : null;
  const trackError = errors.track;
  // The list above a long form: every error that is showing, each linking to its control. Focus stays on the first field.
  const summaryErrors = (Object.keys(errors) as FieldKey[]).flatMap((key) => {
    const message = errors[key];
    return message ? [{ fieldId: key === "track" ? "wiz-track-group" : FIELD_ID[key], message }] : [];
  });

  return (
    <form className="pf-wiz pf-wiz-compact" data-focus-width="creation" action={action} noValidate onSubmit={onSubmit}>
      <FormErrorSummary errors={summaryErrors} focusOnShow={false} />
      <input type="hidden" name="track" value={draft.track} />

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
            if (dirty) {
              event.preventDefault();
              setLeaving(true);
            }
          }}
        >
          <span aria-hidden="true">×</span>
        </Link>
      </div>

      <div className="pf-wiz-workspace">
      <div className="pf-wiz-compact-body pf-paper" data-testid="wizard-compact">
        <div className="pf-wiz-group" id="wiz-kind-group">
          <p className="pf-wiz-group-label" id="wiz-kind-label">Kind</p>
          <SegmentedControl className="ui-choice pf-wiz-kind-switch" label="Kind" items={KINDS} value={kind === "hardware" ? "hardware" : "software"} onChange={pickKind} />
        </div>
        {kind !== "hardware" ? (
          <div className="pf-wiz-group" id="wiz-track-group" aria-describedby={trackError ? "wiz-compact-track-error" : undefined}>
            <p className="pf-wiz-group-label" id="wiz-track-label">Track</p>
            <SegmentedControl className="ui-choice" label="Track" items={TRACKS} value={draft.track} onChange={(key) => set("track", key)} />
            <InlineError id="wiz-compact-track-error">{trackError}</InlineError>
          </div>
        ) : null}

        <Field id={FIELD_ID.description} label="Your idea" hint={`At least 10 characters. ${count(draft.description.length, PROJECT_DESCRIPTION_MAX)}`} error={errors.description}>
          <Textarea
            name="description"
            rows={3}
            maxLength={PROJECT_DESCRIPTION_MAX}
            placeholder={kind === "hardware" ? "A board that..." : "A command line tool that..."}
            value={draft.description}
            onChange={(event) => set("description", event.target.value)}
          />
        </Field>

        <Field id={FIELD_ID.title} label="Project name" hint={`A working title is fine. ${count(draft.title.length, PROJECT_TITLE_MAX)}`} error={errors.title}>
          <Input name="title" type="text" maxLength={PROJECT_TITLE_MAX} placeholder="untitled" value={draft.title} onChange={(event) => set("title", event.target.value)} />
        </Field>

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

        <p className="pf-wiz-public">
          Every project is public, including drafts and journals. Do not put personal details in them.
          {kind === "hardware" ? " Hardware projects use a Lapse recording. You will link it in your journal entry." : ""}
        </p>
      </div>

      <aside className="pf-wiz-draft" aria-label="Project preview">
        <h2 className="pf-z-heading">Your project</h2>
        <ProjectPreviewCard title={draft.title} description={draft.description} track={draft.track} />
        <p className="pf-wiz-preview-note">Nothing is created until you choose Create project.</p>
      </aside>

      <div className="pf-wiz-footer">
      {serverMessage ? <Callout tone="error" live className="pf-wiz-server">{serverMessage}</Callout> : null}

      <div className="pf-wiz-bar">
        <span />
        <Button type="submit" variant="primary" loading={pending || done} loadingLabel="Creating">
          Create project
        </Button>
      </div>

      </div>
      </div>

      <PfModal open={leaving} onClose={() => setLeaving(false)} title="Leave without creating?" size="confirm" closeButton={false} initialFocus="button[data-stay]">
        <div className="pf-wiz-leave">
          <p>Leave without creating? Nothing is saved.</p>
          <div className="pf-wiz-leave-actions">
            <Button data-stay onClick={() => setLeaving(false)}>Stay</Button>
            <Button variant="primary" onClick={leave}>Leave</Button>
          </div>
        </div>
      </PfModal>
    </form>
  );
}
