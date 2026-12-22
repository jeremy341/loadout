"use client";

import { useParams } from "next/navigation";
import { useActionState, useCallback, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input } from "@/components/ui/Field";
import { listJournalLapseEntries, setJournalLapseUrl, type JournalLapseFormState, type LapseJournalLink } from "@/lib/platform/journal-actions";
import { MAX_LAPSE_URL_LENGTH } from "@/lib/platform/lapse-constants";

const idle: JournalLapseFormState = { status: "idle" };

function LapseEntryForm({ projectId, entry }: Readonly<{ projectId: string; entry: LapseJournalLink }>) {
  const fieldId = useId();
  const [value, setValue] = useState(entry.lapseUrl ?? "");
  const [savedUrl, setSavedUrl] = useState(entry.lapseUrl);
  const save = useCallback(async (previous: JournalLapseFormState, formData: FormData) => {
    const result = await setJournalLapseUrl(previous, formData);
    if (result.status === "saved") {
      setValue(result.savedUrl ?? "");
      setSavedUrl(result.savedUrl ?? null);
    }
    return result;
  }, []);
  const [state, action, pending] = useActionState(save, idle);
  const fieldError = state.status === "error" && state.field === "lapseUrl" ? state.message : undefined;
  const formError = state.status === "error" && !state.field ? state.message : null;
  const verified = state.status === "saved" ? state.verified : entry.verified;

  if (!entry.editable) {
    return (
      <li className="flex flex-col gap-2">
        <p className="font-semibold">{entry.title}</p>
        {savedUrl ? (
          <a className="break-all underline" href={savedUrl} target="_blank" rel="noopener noreferrer">{savedUrl}</a>
        ) : (
          <p>No Lapse recording is linked to this entry.</p>
        )}
        <p className="text-sm">This journal entry is locked, so its recording link cannot be changed.</p>
        {savedUrl && verified === false ? <UnverifiedNotice /> : null}
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-2">
      <p className="font-semibold">{entry.title}</p>
      {savedUrl ? <a className="break-all underline" href={savedUrl} target="_blank" rel="noopener noreferrer">{savedUrl}</a> : <p>No recording linked yet.</p>}
      {savedUrl && verified === false ? <UnverifiedNotice /> : null}
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="entryId" value={entry.id} />
        <Field
          id={fieldId}
          label="Lapse recording link (optional)"
          hint="Recordings from your Hackatime projects reach reviewers automatically once Hackatime is connected. Paste a link here only if a recording is not showing up."
          error={fieldError}
        >
          <Input
            name="lapseUrl"
            type="url"
            inputMode="url"
            autoComplete="url"
            maxLength={MAX_LAPSE_URL_LENGTH}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            disabled={pending}
            placeholder="https://…"
          />
        </Field>
        {formError ? <Callout tone="error" live>{formError}</Callout> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="secondary" loading={pending} loadingLabel="Saving">Save recording</Button>
          {savedUrl ? <Button type="submit" variant="danger" name="remove" value="true" formNoValidate disabled={pending}>Remove recording</Button> : null}
          <p className="text-sm" role="status" aria-live="polite">{state.status === "saved" ? state.message : ""}</p>
        </div>
      </form>
    </li>
  );
}

function UnverifiedNotice() {
  return <Callout tone="warning">The Lapse host list is not configured. This HTTPS link is accepted but unverified; reviewers will check it manually.</Callout>;
}

type PanelState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; open: boolean; entries: LapseJournalLink[] };

export function LapsePanel() {
  const { id: projectId } = useParams<{ id: string }>();
  const [attempt, setAttempt] = useState(0);
  const [panel, setPanel] = useState<PanelState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    listJournalLapseEntries(projectId)
      .then((result) => {
        if (!active) return;
        setPanel(result.ok ? { status: "ready", open: result.open, entries: result.entries } : { status: "error", message: result.message });
      })
      .catch(() => {
        if (active) setPanel({ status: "error", message: "Recording links could not be loaded." });
      });
    return () => {
      active = false;
    };
  }, [projectId, attempt]);

  return (
    <div className="flex flex-col gap-4">
      <Callout tone="info">Lapse links are an optional fallback. Recordings from linked Hackatime projects reach reviewers automatically. Only reviewers can see pasted links.</Callout>
      {panel.status === "loading" ? <p role="status">Loading Lapse recording links…</p> : null}
      {panel.status === "error" ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert">{panel.message}</p>
          <Button variant="secondary" onClick={() => { setPanel({ status: "loading" }); setAttempt((value) => value + 1); }}>Try again</Button>
        </div>
      ) : null}
      {panel.status === "ready" && panel.entries.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p>{panel.open ? "You can write a journal entry if you need to paste a missing recording link." : "This project is locked and has no journal entries."}</p>
          {panel.open ? <Button href={`/dashboard/projects/${projectId}/journal/new`}>Write a journal entry</Button> : null}
        </div>
      ) : null}
      {panel.status === "ready" && panel.entries.length > 0 ? (
        <>
          {!panel.open ? <p>This project is locked. Existing recording links are read-only.</p> : null}
          <ul className="flex flex-col gap-4">
            {panel.entries.map((entry) => <LapseEntryForm key={entry.id} projectId={projectId} entry={entry} />)}
          </ul>
          {panel.open ? <Button variant="secondary" href={`/dashboard/projects/${projectId}/journal/new`}>Write a journal entry</Button> : null}
        </>
      ) : null}
    </div>
  );
}
