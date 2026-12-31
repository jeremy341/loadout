"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { queueSavedJournalEntry } from "@/components/effects/tape/saved-journal-entry";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input } from "@/components/ui/Field";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { InlineError } from "@/components/ui/InlineError";
import { PageHeader } from "@/components/ui/PageHeader";
import { JOURNAL_BODY_MAX, JOURNAL_HOURS_MAX, JOURNAL_TITLE_MAX, journalTextLength, journalTextNeeded, lapseAdvice, writingLength } from "@/lib/platform/journal";
import { addJournalEntry, updateJournalEntry, type JournalFormState } from "@/lib/platform/journal-actions";
import {
  MAX_PHOTOS_PER_ENTRY,
  bodyWithPhotos,
  draftKey,
  insertBlock,
  joinHours,
  oreEstimateLine,
  photoAltText,
  photoMarkdown,
  photosInText,
  photosNeeded,
  photosOutsideText,
  splitHours,
} from "@/lib/platform/journal-writer";
import type { WriterData } from "@/lib/platform/journal-writer-data";
import { cdnFileId, photoSrc } from "@/lib/platform/media-url";
import { journalLockedText } from "@/lib/platform/project-status";
import { BackLink } from "./BackLink";
import { DeleteJournalEntry } from "./DeleteJournalEntry";
import "./journal-writer.css";
import "./project-journal.css";

const JournalEditor = dynamic(() => import("./JournalEditor"), {
  ssr: false,
  loading: () => <p className="pf-jw-loading">Loading the editor</p>,
});

const idle: JournalFormState = { status: "idle" };
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Enter in a single-line field should not send the whole entry. Saving is the button at the bottom.
function blockEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
}
const digits = (value: string, length: number) => value.replace(/\D/g, "").slice(0, length);

type PhotoDraft = { id: string; alt: string; width: number; height: number; src?: string };
type Fields = { title: string; body: string; hours: string; minutes: string; lapse: string };
// base: what the page held when the draft was written. A draft of an entry that has changed since is not brought back over it.
type Draft = Fields & { base: string };

function readDraft(key: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) window.localStorage.setItem(key, JSON.stringify(draft));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage can be blocked or full; the page works without it.
  }
}

// The full page journal writer, laid out and behaving like Stasis's (new and edit session pages): the guidelines, then one plate
// with the title, the time as H : MM and the Markdown editor, then one full width Save. Photos go into the text where the builder
// puts them: the toolbar button, a drop or a paste uploads and writes the image line at the cursor. What the text shows is what the
// entry holds. Unsent text is kept in this browser as a draft. LOADOUT's own rules stay: title and time are optional.
export function JournalWriter({ data, uploadsOn }: Readonly<{ data: WriterData; uploadsOn: boolean }>) {
  const { project, entry } = data;
  const router = useRouter();
  const [state, action, pending] = useActionState(entry ? updateJournalEntry : addJournalEntry, idle);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadCount = useRef(0);
  const [initial] = useState<Fields>(() => {
    const parts = splitHours(entry?.hours ?? 0);
    return {
      title: entry?.title ?? "",
      body: entry ? bodyWithPhotos(entry.body, data.photos.filter((photo) => photo.entryId)) : "",
      hours: entry ? String(parts.hours) : "",
      minutes: entry ? String(parts.minutes).padStart(2, "0") : "",
      lapse: entry?.lapseUrl ?? "",
    };
  });
  const base = useMemo(() => JSON.stringify(initial), [initial]);
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [hoursPart, setHoursPart] = useState(initial.hours);
  const [minutesPart, setMinutesPart] = useState(initial.minutes);
  const [lapse, setLapse] = useState(initial.lapse);
  const [photos, setPhotos] = useState<PhotoDraft[]>(() => data.photos.map(({ id, alt, width, height, src }) => ({ id, alt, width, height, src })));
  const [restored, setRestored] = useState(false);
  const [ready, setReady] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // The hours field is checked when it is left, then live once it has been checked.
  const [hoursTouched, setHoursTouched] = useState(false);
  const key = draftKey(project.id, entry?.id);
  const ids = { title: useId(), body: useId(), hours: useId(), minutes: useId(), lapse: useId(), hoursHint: useId(), advice: useId(), bodyHint: useId(), guide: useId() };
  const errIds = { body: useId(), hours: useId() };
  const hardware = project.track === "Hardware";

  // Restore unsent text once, after the page has loaded in the browser. localStorage does not exist on the server, so this cannot
  // be the initial state without a hydration mismatch.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    const draft = readDraft(key);
    if (draft && draft.base === base) {
      setTitle(draft.title ?? "");
      setBody(draft.body ?? "");
      setHoursPart(draft.hours ?? "");
      setMinutesPart(draft.minutes ?? "");
      setLapse(draft.lapse ?? "");
      setRestored(true);
    }
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [key, base]);

  const changed = title !== initial.title || body !== initial.body || hoursPart !== initial.hours || minutesPart !== initial.minutes || lapse !== initial.lapse;
  useEffect(() => {
    if (!ready || state.status === "saved") return;
    writeDraft(key, changed ? { title, body, hours: hoursPart, minutes: minutesPart, lapse, base } : null);
    if (!changed) return;
    const timer = window.setTimeout(() => setSavedAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })), 800);
    return () => window.clearTimeout(timer);
  }, [ready, changed, key, base, title, body, hoursPart, minutesPart, lapse, state.status]);

  useEffect(() => {
    if (state.status === "saved") {
      writeDraft(key, null);
      // An upload that never made it into the text is not part of the entry, so its file goes now.
      const attached = new Set(data.photos.filter((photo) => photo.entryId).map((photo) => photo.id));
      for (const photo of photosOutsideText(body, photos)) {
        if (!attached.has(photo.id)) void fetch(`/api/journal-media/${photo.id}`, { method: "DELETE", keepalive: true }).catch(() => undefined);
      }
      queueSavedJournalEntry(state.entryId);
      router.push(state.href ?? `/dashboard/projects/${project.id}`);
      router.refresh();
    }
    if (state.status === "error" && state.field) {
      const target = state.field === "body" ? document.getElementById(ids.body) : form.current?.querySelector<HTMLElement>(`[name="${state.field === "hours" ? "hoursPart" : state.field}"]`);
      target?.focus();
    }
    // Only a new answer from the server runs this; the text and photos are read as they are at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const hours = joinHours(hoursPart, minutesPart);
  const hoursProblem = Number(minutesPart) > 59 ? "Minutes go from 0 to 59." : hours > JOURNAL_HOURS_MAX ? `One entry covers up to ${JOURNAL_HOURS_MAX} hours.` : null;
  const inText = photosInText(body, photos);
  const outside = photosOutsideText(body, photos);
  const textLen = journalTextLength(body);
  const textNeed = journalTextNeeded(hours);
  const photoNeed = photosNeeded(hours);
  const written = writingLength(body);
  // The estimates only describe a value that can be saved, so a typo does not produce a made-up Ore figure.
  const ore = hoursProblem ? null : oreEstimateLine(hours, true);
  const advice = lapseAdvice(hours, project.track ?? "");
  const full = photos.length + uploading >= MAX_PHOTOS_PER_ENTRY;
  const err = (field: string) => (state.status === "error" && state.field === field ? state.message : undefined);
  const hoursError = (hoursTouched && hoursProblem ? hoursProblem : undefined) ?? err("hours");
  const bodyError = err("body");

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!hoursProblem) return;
    event.preventDefault();
    setHoursTouched(true);
    form.current?.querySelector<HTMLElement>('[name="hoursPart"]')?.focus();
  };

  const upload = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setPhotoError(null);
      const images = files.filter((file) => PHOTO_TYPES.includes(file.type));
      if (images.length < files.length) setPhotoError("Use a JPEG, PNG or WebP image.");
      const accepted = images.slice(0, Math.max(0, MAX_PHOTOS_PER_ENTRY - photos.length - uploading));
      if (accepted.length < images.length) setPhotoError(`One entry holds up to ${MAX_PHOTOS_PER_ENTRY} photos.`);
      if (accepted.length === 0) return;

      // A line per file holds its place at the cursor while it uploads, so the builder can keep writing.
      const jobs = accepted.map((file) => {
        uploadCount.current += 1;
        return { file, mark: `![Uploading ${photoAltText(file.name)}...](uploading:${uploadCount.current})` };
      });
      const box = document.getElementById(ids.body) as HTMLTextAreaElement | null;
      const at = box && (box.selectionStart > 0 || document.activeElement === box) ? box.selectionStart : null;
      setBody((now) => insertBlock(now, at, jobs.map((job) => job.mark).join("\n\n")));
      setUploading((count) => count + jobs.length);

      for (const job of jobs) {
        const send = new FormData();
        send.set("file", job.file);
        send.set("projectId", project.id);
        send.set("kind", "photo");
        if (entry) send.set("entryId", entry.id);
        let line = "";
        try {
          const res = await fetch("/api/journal-media", { method: "POST", body: send });
          const json = (await res.json().catch(() => ({}))) as { id?: string; url?: string; width?: number; height?: number; error?: string };
          if (!res.ok || !json.id || !json.url) setPhotoError(json.error ?? "The upload failed. Try again.");
          else {
            const alt = photoAltText(job.file.name);
            const src = cdnFileId(json.url) ? json.url : undefined;
            const photo = { id: json.id, alt, width: json.width ?? 1, height: json.height ?? 1, src };
            line = photoMarkdown(alt, photoSrc(photo));
            setPhotos((list) => [...list, photo]);
          }
        } catch {
          setPhotoError("The upload failed. Check your connection and try again.");
        }
        setBody((now) => now.replace(job.mark, () => line));
        setUploading((count) => count - 1);
      }
    },
    [entry, ids.body, photos.length, project.id, uploading],
  );

  const pick = useCallback(() => fileInput.current?.click(), []);

  const onPaste = (event: ClipboardEvent) => {
    const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (!uploadsOn || files.length === 0) return;
    event.preventDefault();
    void upload(files);
  };
  const onDrop = (event: DragEvent) => {
    if (!uploadsOn || event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    void upload(Array.from(event.dataTransfer.files));
  };

  async function removeUpload(id: string) {
    setPhotoError(null);
    try {
      const res = await fetch(`/api/journal-media/${id}`, { method: "DELETE" });
      if (res.ok) setPhotos((list) => list.filter((photo) => photo.id !== id));
      else setPhotoError("That photo could not be removed. Try again.");
    } catch {
      setPhotoError("That photo could not be removed. Check your connection and try again.");
    }
  }

  const status = pending
    ? "Saving"
    : state.status === "error"
      ? "Not saved. Check the marked fields."
      : state.status === "saved"
        ? "Saved"
        : !changed
          ? "No changes yet"
          : savedAt
            ? `Not saved yet. Draft saved ${savedAt}.`
            : "Not saved yet.";
  const bannerError = state.status === "error" && !state.field ? state.message : null;
  // The list above the long form: the server's field error, linking to its control. Focus already moves to that field on a failed save.
  const fieldTargets: Record<string, string> = { title: ids.title, body: ids.body, hours: ids.hours, lapseUrl: ids.lapse };
  const summaryTarget = state.status === "error" && state.field ? fieldTargets[state.field] : undefined;
  const summaryErrors = summaryTarget && state.status === "error" ? [{ fieldId: summaryTarget, message: state.message }] : [];

  return (
    <div className="pf-jw" data-focus-width="writer">
      <BackLink href={`/dashboard/projects/${project.id}`}>Back to {project.title}</BackLink>
      <PageHeader title={entry ? "Edit journal entry" : "New journal entry"} lead={`Project: ${project.title}`} />

      {!data.open ? (
        <section className="pf-jw-plate pf-plate" aria-labelledby={`${ids.body}-locked`}>
          <h2 id={`${ids.body}-locked`}>Journal locked</h2>
          <p className="pf-journal-locked" role="note">{journalLockedText(project.rejected)}</p>
        </section>
      ) : (
        <>
          <section className="pf-jw-guide pf-jw-plate pf-plate" aria-labelledby={ids.guide}>
            <h2 id={ids.guide}>Journal entry guidelines</h2>
            <ul>
              <li>Include your thoughts, failures and dead ends, not just the final steps.</li>
              <li>A journal is optional. Write an entry whenever you want to show your progress.</li>
              <li>If an entry logs time, write 100 characters for every hour, and at least 100. Images do not count.</li>
              <li>{uploadsOn ? "Add one photo for every 4 hours, and at least one." : "Photos are not required yet, because uploads are off on this site."}</li>
            </ul>
          </section>

          <form ref={form} action={action} onSubmit={onSubmit} className="pf-jw-form" noValidate>
            <FormErrorSummary errors={summaryErrors} focusOnShow={false} />
            <input type="hidden" name="projectId" value={project.id} />
            {entry ? <input type="hidden" name="entryId" value={entry.id} /> : null}
            <input type="hidden" name="hours" value={hours > 0 ? String(hours) : ""} />
            <input type="hidden" name="photos" value={JSON.stringify(inText)} />
            <input type="hidden" name="body" value={body} />

            <div className="pf-jw-main pf-jw-plate pf-plate">
              {restored ? (
                <p className="pf-hint pf-jw-cap" role="note">Your unsent draft is back.</p>
              ) : null}

              <Field id={ids.title} label="Title (optional)" error={err("title")}>
                <Input name="title" type="text" maxLength={JOURNAL_TITLE_MAX} placeholder="What did you work on?" value={title} onChange={(event) => setTitle(event.target.value)} onKeyDown={blockEnter} />
              </Field>

              <div className="pf-jw-time-field">
                <span className="pf-jw-label" id={`${ids.hours}-label`}>Time Hackatime didn&rsquo;t track (optional)</span>
                <p className="pf-hint pf-jw-cap" id={ids.hoursHint}>
                  Hackatime time counts by itself, so don&rsquo;t enter it again. This is for work it can&rsquo;t see, such as art. Up to {JOURNAL_HOURS_MAX} hours in one entry. A reviewer approves them later.
                </p>
                <div className="pf-jw-time" role="group" aria-labelledby={`${ids.hours}-label`} data-invalid={hoursError ? true : undefined}>
                  <input
                    id={ids.hours}
                    name="hoursPart"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    value={hoursPart}
                    onChange={(event) => setHoursPart(digits(event.target.value, 3))}
                    onFocus={(event) => event.target.select()}
                    onBlur={() => setHoursTouched(true)}
                    onKeyDown={blockEnter}
                    aria-label="Hours"
                    aria-describedby={[ids.hoursHint, advice && !hoursProblem ? ids.advice : null, hoursError ? errIds.hours : null].filter(Boolean).join(" ")}
                    aria-invalid={hoursError ? true : undefined}
                  />
                  <span aria-hidden="true">H</span>
                  <span aria-hidden="true">:</span>
                  <input
                    id={ids.minutes}
                    name="minutesPart"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="00"
                    value={minutesPart}
                    onChange={(event) => setMinutesPart(digits(event.target.value, 2))}
                    onFocus={(event) => event.target.select()}
                    onBlur={() => setHoursTouched(true)}
                    onKeyDown={blockEnter}
                    aria-label="Minutes"
                  />
                  <span aria-hidden="true">MM</span>
                </div>
                {advice && !hoursProblem ? <p className="pf-jw-note pf-jw-note-hot" id={ids.advice} role="status">{advice}</p> : null}
                {ore ? (
                  <p className="pf-jw-note pf-jw-ore" data-testid="ore-line">
                    <Image className="pf-ore-icon" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
                    {ore} Only you see this.
                  </p>
                ) : null}
                <InlineError id={errIds.hours}>{hoursError}</InlineError>
              </div>

              <div className="pf-jw-writing">
                <label className="pf-jw-label" htmlFor={ids.body}>What did you work on?</label>
                <p className="pf-hint pf-jw-cap" id={ids.bodyHint}>
                  {uploadsOn
                    ? `Write in Markdown. Drop, paste or add up to ${MAX_PHOTOS_PER_ENTRY} photos where you want them. JPEG, PNG or WebP, up to 10 MB. Location data is removed.`
                    : "Write in Markdown. Photo uploads are off on this site for now."}
                </p>
                {data.keptPhotoIds.length > 0 ? (
                  <p className="pf-hint pf-jw-cap" role="note">A reviewer has decided this entry, so its saved photos stay in the text.</p>
                ) : null}
                <div className="pf-jw-md" onPaste={onPaste} onDrop={onDrop} onDragOver={(event) => event.preventDefault()}>
                  <JournalEditor
                    id={ids.body}
                    value={body}
                    onChange={setBody}
                    onPickPhoto={uploadsOn ? pick : null}
                    describedBy={[ids.bodyHint, bodyError ? errIds.body : null].filter(Boolean).join(" ")}
                    invalid={Boolean(bodyError)}
                  />
                </div>
                {uploadsOn ? (
                  <input
                    ref={fileInput}
                    type="file"
                    accept={PHOTO_TYPES.join(",")}
                    multiple
                    className="pf-sr"
                    tabIndex={-1}
                    aria-label="Photo files"
                    disabled={full}
                    onChange={(event) => {
                      void upload(Array.from(event.target.files ?? []));
                      event.target.value = "";
                    }}
                  />
                ) : null}
                <InlineError id={errIds.body}>{bodyError}</InlineError>
                <InlineError>{photoError}</InlineError>
                <p className="pf-jw-count" data-testid="chars-count" data-met={textLen >= textNeed}>
                  {textNeed > 0 ? `${textLen} of ${textNeed} characters needed` : `${textLen} characters. No minimum, because this entry logs no time.`}
                  <span className="pf-jw-count-max"> · {written} of {JOURNAL_BODY_MAX} allowed</span>
                </p>
                {uploadsOn ? (
                  <p className="pf-jw-count" data-testid="photos-count" data-met={inText.length >= photoNeed} role="status">
                    {uploading > 0 ? "Uploading. " : ""}
                    {inText.length} of {photoNeed} photos needed
                  </p>
                ) : null}

                {outside.length > 0 ? (
                  <div className="pf-jw-outside">
                    <p className="pf-hint pf-jw-cap">These photos are not in your text, so they are not part of the entry.</p>
                    <ul data-testid="photo-list">
                      {outside.map((photo, index) => (
                        <li key={photo.id}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={photoSrc(photo)} alt={photo.alt || `Uploaded photo ${index + 1}`} width={photo.width} height={photo.height} loading="lazy" referrerPolicy="no-referrer" />
                          <Button onClick={() => setBody((now) => insertBlock(now, null, photoMarkdown(photo.alt, photoSrc(photo))))} aria-label={`Put photo ${index + 1} in the text`}>
                            Put in text
                          </Button>
                          {data.photos.some((saved) => saved.id === photo.id && saved.entryId) ? null : (
                            <Button variant="danger" onClick={() => void removeUpload(photo.id)} aria-label={`Delete photo ${index + 1}`}>
                              Delete
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              {hardware ? (
                <div className="pf-jw-lapse">
                  <Field id={ids.lapse} label="Lapse recording (optional per entry)" hint="Paste the recording for this entry. The project needs at least one recording, from a connected Hackatime project or a link here. Only reviewers see it." error={err("lapseUrl")}>
                    <Input
                      name="lapseUrl"
                      type="url"
                      inputMode="url"
                      placeholder="https://lapse.hackclub.com/timelapse/..."
                      value={lapse}
                      onChange={(event) => setLapse(event.target.value)}
                      onKeyDown={blockEnter}
                    />
                  </Field>
                  {state.status === "saved" && state.lapseVerified === false ? (
                    <Callout tone="warning">The Lapse host list is not configured. This HTTPS link is accepted but unverified; reviewers will check it manually.</Callout>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="pf-jw-send" role="group" aria-label="Save">
              {bannerError ? <Callout tone="error" live className="pf-jw-callout">{bannerError}</Callout> : null}
              <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving" disabled={uploading > 0}>
                {entry ? "Save changes" : "Save journal entry"}
              </Button>
              <p className="pf-jw-saved" role="status" aria-live="polite" data-testid="save-status">
                {status}
              </p>
            </div>
          </form>

          {entry && entry.status !== "approved" ? (
            <div className="pf-jw-delete">
              <DeleteJournalEntry id={entry.id} title={entry.title || "Untitled entry"} after={`/dashboard/projects/${project.id}`} label="Delete this entry..." />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
