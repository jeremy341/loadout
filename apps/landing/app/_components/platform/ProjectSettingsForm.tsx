"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useState } from "react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/Field";
import { InlineError } from "@/components/ui/InlineError";
import { updateProject, type FormState } from "@/lib/platform/actions";
import { checkLinkUrl } from "@/lib/platform/profile";
import { setProjectLinks } from "@/lib/platform/profile-actions";
import { PROJECT_DESCRIPTION_MAX, PROJECT_TITLE_MAX, trackLocked } from "@/lib/platform/projects";
import { CAPABILITY_STATEMENT_MAX, OPEN_SOURCE_LICENSE_MAX } from "@/lib/platform/project-record";
import { TrackChoices } from "./TrackChoices";

export type EditableProject = {
  id: string;
  title: string;
  description: string | null;
  capabilityStatement?: string | null;
  openSourceLicense?: string | null;
  researchMode?: boolean | null;
  track: string | null;
  status: string;
  repoUrl?: string | null;
  demoUrl?: string | null;
};

const idle: FormState = { status: "idle" };

// One Save does both writes. The addresses are checked here first (the same pure rule the server uses), so a bad address stops
// the save before anything is written; then the project fields, then the links.
async function saveProjectAndLinks(prev: FormState, formData: FormData): Promise<FormState> {
  const repo = checkLinkUrl(formData.get("repoUrl"), "source link");
  if (!repo.ok) return { status: "error", field: "repoUrl", message: repo.message };
  const demo = checkLinkUrl(formData.get("demoUrl"), "demo link");
  if (!demo.ok) return { status: "error", field: "demoUrl", message: demo.message };
  const saved = await updateProject(prev, formData);
  if (saved.status !== "saved") return saved;
  const links = await setProjectLinks(prev, formData);
  return links.status === "saved" ? saved : links;
}

// The Settings tab form: name, description, source and demo addresses and track, one Save. Errors sit at the field they belong to;
// an error with no field is one Callout above the Save button.
export function ProjectSettingsForm({ project }: Readonly<{ project: EditableProject }>) {
  const router = useRouter();
  const [state, action, pending] = useActionState(saveProjectAndLinks, idle);
  // Controlled, because React resets uncontrolled fields after every form action, even one that returned an error.
  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description ?? "");
  const [capabilityStatement, setCapabilityStatement] = useState(project.capabilityStatement ?? "");
  const [openSourceLicense, setOpenSourceLicense] = useState(project.openSourceLicense ?? "");
  const [researchMode, setResearchMode] = useState(Boolean(project.researchMode));
  const [repoUrl, setRepoUrl] = useState(project.repoUrl ?? "");
  const [demoUrl, setDemoUrl] = useState(project.demoUrl ?? "");
  const [track, setTrack] = useState(project.track ?? "");
  // "Saved." describes the text as it was saved, so any edit afterwards (caught by the form-level handler) retires it.
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const trackErrorId = useId();
  const lockedId = useId();

  // The links are a second write after the project fields; refresh once both are in so the page props are current.
  useEffect(() => {
    if (state.status === "saved") router.refresh();
  }, [state, router]);

  const fieldError = (field: string) => (state.status === "error" && state.field === field ? state.message : undefined);
  const locked = trackLocked(project.status);
  const trackError = fieldError("track");
  const generalError = state.status === "error" && !state.field ? state.message : undefined;

  return (
    <div className="pf-op-section">
      <form action={action} className="pf-op-form" noValidate onChange={() => setDismissed(state)}>
        <input type="hidden" name="id" value={project.id} />
        <Field label="Project name" required error={fieldError("title")}>
          <Input name="title" type="text" maxLength={PROJECT_TITLE_MAX} value={title} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="Description (optional)" error={fieldError("description")}>
          <Textarea name="description" maxLength={PROJECT_DESCRIPTION_MAX} value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <Field
          label="Capability Statement"
          hint="What new technical capability does this project create, expose, improve, automate, accelerate, or make easier?"
          error={fieldError("capabilityStatement")}
        >
          <Textarea name="capabilityStatement" rows={4} maxLength={CAPABILITY_STATEMENT_MAX} value={capabilityStatement} onChange={(event) => setCapabilityStatement(event.target.value)} />
        </Field>
        <Field
          label="Open-source licence"
          hint="Name the open-source licence used by the source repository."
          error={fieldError("openSourceLicense")}
        >
          <Input name="openSourceLicense" type="text" maxLength={OPEN_SOURCE_LICENSE_MAX} value={openSourceLicense} onChange={(event) => setOpenSourceLicense(event.target.value)} />
        </Field>
        <input type="hidden" name="researchModePresent" value="1" />
        <Checkbox
          name="researchMode"
          label="Research Mode"
          hint="Mark this project when its main purpose is a technical experiment, reproduction, benchmark, reverse-engineering effort, or investigation. It stays in the selected technical track."
          checked={researchMode}
          onChange={(event) => setResearchMode(event.target.checked)}
          error={fieldError("researchMode")}
        />
        <Field label="Source code address (optional)" hint="A public https address. Needed if you want other builders to equip your project from the Toolbelt." error={fieldError("repoUrl")}>
          <Input name="repoUrl" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={repoUrl} onChange={(event) => setRepoUrl(event.target.value)} />
        </Field>
        <Field label="Demo address (optional)" error={fieldError("demoUrl")}>
          <Input name="demoUrl" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={demoUrl} onChange={(event) => setDemoUrl(event.target.value)} />
        </Field>
        <fieldset className="pf-field pf-choices" aria-describedby={trackError ? trackErrorId : undefined}>
          <legend>Track</legend>
          <TrackChoices value={track} onChange={setTrack} locked={locked} allowLater={project.track === null} />
          <p className="pf-hint">
            {locked
              ? "The track is locked: this project has been submitted."
              : "The track locks when you submit. You can change it while the project is a draft or after a reviewer asks for changes."}
          </p>
          <InlineError id={trackErrorId}>{trackError}</InlineError>
        </fieldset>
        {locked ? <p className="pf-hint" id={lockedId}>This project is with the reviewers or approved, so it can&apos;t be edited right now.</p> : null}
        <div aria-live="polite">
          {generalError ? <Callout tone="error" live title="Not saved">{generalError}</Callout> : null}
          {state.status === "saved" && state !== dismissed ? <p className="pf-saved pf-op-saved" role="status">Saved.</p> : null}
        </div>
        <ActionBar>
          <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving" disabled={locked} aria-describedby={locked ? lockedId : undefined}>
            Save changes
          </Button>
        </ActionBar>
      </form>
    </div>
  );
}
