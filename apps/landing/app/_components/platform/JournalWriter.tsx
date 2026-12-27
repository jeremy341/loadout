"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { queueSavedJournalEntry } from "@/components/effects/tape/saved-journal-entry";
import { ActionBar } from "@/components/ui/ActionBar";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { FormErrorSummary } from "@/components/ui/FormErrorSummary";
import { InlineError } from "@/components/ui/InlineError";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { JOURNAL_BODY_MAX, JOURNAL_HOURS_MAX, JOURNAL_TITLE_MAX, lapseAdvice } from "@/lib/platform/journal";
import { addJournalEntry, updateJournalEntry, type JournalFormState } from "@/lib/platform/journal-actions";
import {
  MAX_PHOTOS_PER_ENTRY,
  draftKey,
  joinHours,
  oreEstimateLine,
  photosNeeded,
  previewEntry,
  splitHours,
} from "@/lib/platform/journal-writer";
import type { WriterData } from "@/lib/platform/journal-writer-data";
import { mediaUrl } from "@/lib/platform/media-url";
import { journalTextLength, journalTextNeeded } from "@/lib/platform/journal";
import { journalLockedText } from "@/lib/platform/project-status";
import { JournalEntryCard } from "./JournalEntryCard";
import { PfModal } from "./PfModal";
import "./journal-writer.css";
import "./project-journal.css";

const idle: JournalFormState = { status: "idle" };
// The toolbar buttons: Markdown put around the selection, or around a placeholder word when nothing is selected.
const TOOLS = [
  { label: "Bold", before: "**", after: "**", fallback: "bold text", line: false },
  { label: "Italic", before: "*", after: "*", fallback: "italic text", line: false },
  { label: "Heading", before: "## ", after: "", fallback: "Heading", line: true },
  { label: "Link", before: "[", after: "](https://)", fallback: "link text", line: false },
  { label: "List", before: "- ", after: "", fallback: "List item", line: true },
] as const;
// Five minute steps. Hours are free-form as in Pixl (kept to two decimals), so an entry saved with another minute value keeps it
// as an extra option instead of being rounded when it is edited.
const MINUTE_STEPS = Array.from({ length: 12 }, (_, i) => i * 5);
const minuteOptions = (current: string): number[] => {
  const value = Number(current);
  if (!Number.isInteger(value) || value < 0 || value > 59 || MINUTE_STEPS.includes(value)) return MINUTE_STEPS;
  return [...MINUTE_STEPS, value].sort((a, b) => a - b);
};

// Enter in a single-line field should not send the whole entry. Saving is the button at the bottom.
function blockEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
}
type PhotoDraft = { id: string; alt: string; width: number; height: number };
type Draft = { title: string; body: string; hours: string; minutes: string; lapse: string };

function readDraft(key: string): Draft | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) window.sessionStorage.setItem(key, JSON.stringify(draft));
    else window.sessionStorage.removeItem(key);
  } catch {
    // Storage can be blocked or full; the page works without it.
  }
}

// The full page journal writer, a focus page: the way back, the title, titled guideline and compose Panels, then Title, Time spent,
// the writing box with its toolbar, photos, the Lapse link (Hardware only), and the one primary
// Save with its inline state beside it. Preview is a button that swaps the writing box for
// how a visitor will read the entry; it is not live. Unsent text is kept in sessionStorage only.
export function JournalWriter({ data, uploadsOn }: Readonly<{ data: WriterData; uploadsOn: boolean }>) {
  const { project, entry } = data;
  const router = useRouter();
  const [state, action, pending] = useActionState(entry ? updateJournalEntry : addJournalEntry, idle);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const initial = useMemo(() => {
    const parts = splitHours(entry?.hours ?? 0);
    return { title: entry?.title ?? "", body: entry?.body ?? "", hours: entry ? String(parts.hours) : "", minutes: String(parts.minutes), lapse: entry?.lapseUrl ?? "" };
  }, [entry]);
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [hoursPart, setHoursPart] = useState(initial.hours);
  const [minutesPart, setMinutesPart] = useState(initial.minutes);
  const [lapse, setLapse] = useState(initial.lapse);
  const [photos, setPhotos] = useState<PhotoDraft[]>(data.photos.map((photo) => ({ id: photo.id, alt: photo.alt, width: photo.width, height: photo.height })));
  const [preview, setPreview] = useState(false);
  const [previewAt, setPreviewAt] = useState<Date>(() => entry?.createdAt ?? new Date(0));
  const [restored, setRestored] = useState(false);
  const [ready, setReady] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // The photo waiting on the remove confirm, and whether its delete request is in flight.
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const removedRef = useRef(false);
  const photosHeading = useRef<HTMLHeadingElement>(null);
  // The hours field is checked when it is left, then live once it has been checked.
  const [hoursTouched, setHoursTouched] = useState(false);
  const key = draftKey(project.id, entry?.id);
  const ids = { title: useId(), body: useId(), hours: useId(), minutes: useId(), lapse: useId(), hoursHint: useId(), advice: useId(), photoHint: useId() };
  const errIds = { title: useId(), body: useId(), hours: useId(), lapseUrl: useId() };
  const hardware = project.track === "Hardware";

  // Restore unsent text once, after the page has loaded in the browser. sessionStorage does not exist on the server, so this
  // cannot be the initial state without a hydration mismatch.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    const draft = readDraft(key);
    if (draft) {
      setTitle(draft.title ?? "");
      setBody(draft.body ?? "");
      setHoursPart(draft.hours ?? "");
      setMinutesPart(draft.minutes ?? "0");
      setLapse(draft.lapse ?? "");
      setRestored(true);
    }
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [key]);

  const changed = title !== initial.title || body !== initial.body || hoursPart !== initial.hours || minutesPart !== initial.minutes || lapse !== initial.lapse;
  useEffect(() => {
    if (!ready || state.status === "saved") return;
    writeDraft(key, changed ? { title, body, hours: hoursPart, minutes: minutesPart, lapse } : null);
  }, [ready, changed, key, title, body, hoursPart, minutesPart, lapse, state.status]);

  useEffect(() => {
    if (state.status === "saved") {
      writeDraft(key, null);
      queueSavedJournalEntry(state.entryId);
      router.push(state.href ?? `/dashboard/projects/${project.id}`);
      router.refresh();
    }
    if (state.status === "error" && state.field) {
      const name = state.field === "hours" ? "hoursPart" : state.field;
      form.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
    }
  }, [state, key, router, project.id]);

  const hours = joinHours(hoursPart, minutesPart);
  const hoursNumber = Number(hoursPart);
  const hoursProblem =
    hoursPart.trim() !== "" && (!Number.isFinite(hoursNumber) || hoursNumber < 0 || !Number.isInteger(hoursNumber))
      ? "Enter whole hours, 0 or more."
      : hours > JOURNAL_HOURS_MAX
        ? `One entry covers up to ${JOURNAL_HOURS_MAX} hours.`
        : null;
  const textLen = journalTextLength(body);
  const textNeed = journalTextNeeded(hours);
  const photoNeed = photosNeeded(hours);
  // The estimates only describe a value that can be saved, so a typo does not produce a made-up Ore figure.
  const ore = hoursProblem ? null : oreEstimateLine(hours, true);
  const charsMet = textLen >= textNeed;
  const photosMet = !uploadsOn || photos.length >= photoNeed;
  const advice = lapseAdvice(hours, project.track ?? "");
  const err = (field: string) => (state.status === "error" && state.field === field ? state.message : undefined);
  const clientHoursError = hoursTouched && hoursProblem ? hoursProblem : undefined;
  const hoursError = clientHoursError ?? err("hours");

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!hoursProblem) return;
    event.preventDefault();
    setHoursTouched(true);
    form.current?.querySelector<HTMLElement>('[name="hoursPart"]')?.focus();
  };

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploading(true);
    setPhotoError(null);
    let count = photos.length;
    for (const file of Array.from(files)) {
      if (count >= MAX_PHOTOS_PER_ENTRY) {
        setPhotoError(`One entry holds up to ${MAX_PHOTOS_PER_ENTRY} photos.`);
        break;
      }
      const send = new FormData();
      send.set("file", file);
      send.set("projectId", project.id);
      send.set("kind", "photo");
      if (entry) send.set("entryId", entry.id);
      try {
        const res = await fetch("/api/journal-media", { method: "POST", body: send });
        const json = (await res.json().catch(() => ({}))) as { id?: string; width?: number; height?: number; error?: string };
        if (!res.ok || !json.id) {
          setPhotoError(json.error ?? "The upload failed. Try again.");
          break;
        }
        count += 1;
        setPhotos((list) => [...list, { id: json.id as string, alt: "", width: json.width ?? 1, height: json.height ?? 1 }]);
      } catch {
        setPhotoError("The upload failed. Check your connection and try again.");
        break;
      }
    }
    setUploading(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  // Toolbar: put Markdown around the selection (or a placeholder word) and keep the cursor on it, like Stasis's editor toolbar.
  function format(before: string, after: string, fallback: string, linePrefix = false) {
    const box = document.getElementById(ids.body) as HTMLTextAreaElement | null;
    if (!box) return;
    const start = box.selectionStart;
    const end = box.selectionEnd;
    const chosen = body.slice(start, end) || fallback;
    const lead = linePrefix && start > 0 && body[start - 1] !== "\n" ? "\n" : "";
    const next = body.slice(0, start) + lead + before + chosen + after + body.slice(end);
    if (next.length > JOURNAL_BODY_MAX) return;
    setBody(next);
    const from = start + lead.length + before.length;
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(from, from + chosen.length);
    });
  }

  async function removePhoto(id: string) {
    setPhotoError(null);
    setRemoving(true);
    try {
      const res = await fetch(`/api/journal-media/${id}`, { method: "DELETE" });
      if (!res.ok) setPhotoError("That photo could not be removed. Try again.");
      else {
        removedRef.current = true;
        setPhotos((list) => list.filter((photo) => photo.id !== id));
      }
    } catch {
      setPhotoError("That photo could not be removed. Check your connection and try again.");
    }
    setRemoving(false);
    setRemoveId(null);
  }

  const model = previewEntry({
    title,
    body,
    hours,
    date: previewAt,
    photos: photos.map((photo) => ({ id: photo.id, alt: photo.alt.trim() || "Photo for this entry", width: photo.width, height: photo.height })),
  });

  const status = pending
    ? "Saving"
    : state.status === "error"
      ? "Not saved. Check the marked fields."
      : state.status === "saved"
        ? "Saved"
        : changed
          ? "Not saved yet. Your text is kept in this tab."
          : "No changes yet";
  const bannerError = state.status === "error" && !state.field ? state.message : null;
  // The list above the long form: the server's field error, linking to its control. Focus already moves to that field on a failed save.
  const fieldTargets: Record<string, string> = { title: ids.title, body: ids.body, hours: ids.hours, lapseUrl: ids.lapse };
  const summaryTarget = state.status === "error" && state.field ? fieldTargets[state.field] : undefined;
  const summaryErrors = summaryTarget && state.status === "error" ? [{ fieldId: summaryTarget, message: state.message }] : [];

  return (
    <div className="pf-jw" data-focus-width="wide">
      <Link className="pf-back" href={`/dashboard/projects/${project.id}`}>
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to {project.title}
      </Link>
      <PageHeader title={entry ? "Edit journal entry" : "New journal entry"} lead={`Project: ${project.title}`} />

      {!data.open ? (
        <Panel title="Journal locked" className="pf-jw-state-panel">
          <p className="pf-journal-locked" role="note">
            {journalLockedText(data.project.rejected)}
          </p>
        </Panel>
      ) : (
        <>
          <Panel title="Journal entry guidelines" className="pf-jw-guide-panel" action={<Image className="pf-z-icon pf-z-ornament" src="/loadout/sprites/document.png" alt="" width={32} height={32} unoptimized />}>
            <ul className="pf-jw-guide">
              <li>Include your thoughts, failures and dead ends, not just the final steps.</li>
              <li>A journal is optional. Write an entry whenever you want to show your progress.</li>
              <li>If an entry logs time, write 100 characters for every hour, and at least 100. Images do not count.</li>
              <li>{uploadsOn ? "Add one photo for every 4 hours, and at least one." : "Photos are not required yet, because uploads are off on this site."}</li>
            </ul>
          </Panel>

          <Panel title="Entry details" className="pf-jw-compose-panel">
            <form ref={form} action={action} onSubmit={onSubmit} className="pf-jw-form" noValidate>
              <FormErrorSummary errors={summaryErrors} focusOnShow={false} />
              <input type="hidden" name="projectId" value={project.id} />
              {entry ? <input type="hidden" name="entryId" value={entry.id} /> : null}
              <input type="hidden" name="hours" value={hours > 0 ? String(hours) : ""} />
              <input type="hidden" name="photos" value={JSON.stringify(photos.map((photo) => ({ id: photo.id, alt: photo.alt })))} />

              <div className="pf-jw-section">
                {restored ? (
                  <p className="pf-hint" role="note">
                    Your unsent text from this tab is back.
                  </p>
                ) : null}

                <Field id={ids.title} label="Title (optional)" error={err("title")}>
                  <Input name="title" type="text" maxLength={JOURNAL_TITLE_MAX} placeholder="What did you work on?" value={title} onChange={(event) => setTitle(event.target.value)} onKeyDown={blockEnter} />
                </Field>

                <div className="pf-field pf-jw-time-field">
                  <span className="pf-jw-label" id={`${ids.hours}-label`}>Time Hackatime didn&rsquo;t track (optional)</span>
                  <p className="pf-hint pf-jw-cap" id={ids.hoursHint}>
                    Hackatime time counts by itself, so don&rsquo;t enter it again. This is for work it can&rsquo;t see, such as art. Leave it at 0 for an entry that logs no time. Up to {JOURNAL_HOURS_MAX} hours in one entry. A reviewer approves them later.
                  </p>
                  <div className="pf-jw-time" role="group" aria-labelledby={`${ids.hours}-label`}>
                    <span className="pf-jw-unit">
                      <Input
                        id={ids.hours}
                        name="hoursPart"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={JOURNAL_HOURS_MAX}
                        step={1}
                        placeholder="0"
                        value={hoursPart}
                        onChange={(event) => setHoursPart(event.target.value)}
                        onBlur={() => setHoursTouched(true)}
                        onKeyDown={blockEnter}
                        aria-label="Hours"
                        aria-describedby={[ids.hoursHint, advice && !hoursProblem ? ids.advice : null, hoursError ? errIds.hours : null].filter(Boolean).join(" ")}
                        aria-invalid={hoursError ? true : undefined}
                      />
                      <label htmlFor={ids.hours}>hours</label>
                    </span>
                    <span className="pf-jw-unit">
                      <Select id={ids.minutes} name="minutesPart" value={minutesPart} onChange={(event) => setMinutesPart(event.target.value)} aria-label="Minutes">
                        {minuteOptions(minutesPart).map((minute) => (
                          <option key={minute} value={minute}>
                            {minute}
                          </option>
                        ))}
                      </Select>
                      <label htmlFor={ids.minutes}>minutes</label>
                    </span>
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

                <Field id={ids.body} label="What did you work on?" hint="Write in Markdown. Use the buttons or type it yourself." error={err("body")}>
                  <div className="pf-jw-editor">
                    <div className="pf-jw-toolbar" role="toolbar" aria-label="Formatting" aria-controls={ids.body}>
                      {TOOLS.map((tool) => (
                        <Button key={tool.label} variant="ghost" disabled={preview} onClick={() => format(tool.before, tool.after, tool.fallback, tool.line)}>
                          {tool.label}
                        </Button>
                      ))}
                      {uploadsOn ? (
                        <Button variant="ghost" disabled={uploading || photos.length >= MAX_PHOTOS_PER_ENTRY} onClick={() => fileInput.current?.click()}>
                          Photo
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        className="pf-jw-toggle"
                        aria-pressed={preview}
                        onClick={() => {
                          if (!preview && !entry) setPreviewAt(new Date());
                          setPreview((on) => !on);
                        }}
                      >
                        {preview ? "Write" : "Preview"}
                      </Button>
                    </div>
                    {preview ? (
                      <div className="pf-jw-preview" data-testid="journal-preview">
                        <p className="pf-hint">This is how visitors read your entry.</p>
                        <JournalEntryCard entry={model} handle={project.handle} titleId={`${ids.body}-preview-title`} />
                      </div>
                    ) : null}
                    <Textarea
                      hidden={preview}
                      name="body"
                      className="pf-journal-body pf-jw-body"
                      maxLength={JOURNAL_BODY_MAX}
                      placeholder="Describe what you did in this session..."
                      value={body}
                      onChange={(event) => setBody(event.target.value)}
                      onPaste={(event) => {
                        const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
                        if (uploadsOn && files.length > 0) {
                          event.preventDefault();
                          const list = new DataTransfer();
                          files.forEach((file) => list.items.add(file));
                          void upload(list.files);
                        }
                      }}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        if (uploadsOn && event.dataTransfer.files.length > 0) {
                          event.preventDefault();
                          void upload(event.dataTransfer.files);
                        }
                      }}
                    />
                  </div>
                </Field>
                <p className="pf-jw-count" data-testid="chars-count" data-met={charsMet}>
                  {textNeed > 0 ? `${textLen} of ${textNeed} characters needed` : `${textLen} characters. No minimum, because this entry logs no time.`}
                  <span className="pf-jw-count-max"> · {body.length} of {JOURNAL_BODY_MAX} allowed</span>
                </p>
              </div>

              <section className="pf-jw-section pf-jw-photos" aria-labelledby={`${ids.photoHint}-h`}>
                <h2 id={`${ids.photoHint}-h`} className="pf-jw-label" ref={photosHeading} tabIndex={-1}>Photos</h2>
                {!uploadsOn ? (
                  <p className="pf-hint" data-testid="photos-off">
                    Photo uploads are off on this site for now, so photos are not required yet. When they are on, an entry needs one photo for every 4 hours it logs, and at least one.
                  </p>
                ) : (
                  <>
                    <p className="pf-hint pf-jw-cap" id={ids.photoHint}>
                      JPEG, PNG or WebP, up to 10 MB each, up to {MAX_PHOTOS_PER_ENTRY} per entry. Drop or paste a picture into the writing box, or use the Photo button. Location data is removed. Describe each photo for people who can&apos;t see it.
                    </p>
                    {data.keptPhotoIds.length > 0 ? (
                      <p className="pf-hint pf-jw-cap" role="note">A reviewer has decided this entry, so its saved photos stay. You can still add photos.</p>
                    ) : null}
                    {photos.length > 0 ? (
                      <ul className="pf-jw-photolist" data-testid="photo-list">
                        {photos.map((photo, index) => {
                          const altId = `alt-${photo.id}`;
                          return (
                            <li key={photo.id}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={mediaUrl(photo.id)} alt={photo.alt || `Uploaded photo ${index + 1}`} width={photo.width} height={photo.height} loading="lazy" />
                              <Field id={altId} label={`Describe photo ${index + 1}`} error={err(altId)}>
                                <Input
                                  name={altId}
                                  type="text"
                                  maxLength={200}
                                  value={photo.alt}
                                  onChange={(event) => setPhotos((list) => list.map((item) => (item.id === photo.id ? { ...item, alt: event.target.value } : item)))}
                                />
                              </Field>
                              {data.keptPhotoIds.includes(photo.id) ? null : (
                                <Button variant="danger" onClick={() => setRemoveId(photo.id)} aria-label={`Remove photo ${index + 1}`}>
                                  Remove
                                </Button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple className="pf-sr" tabIndex={-1} aria-label="Photo files" onChange={(event) => void upload(event.target.files)} />
                    <Button disabled={uploading || photos.length >= MAX_PHOTOS_PER_ENTRY} onClick={() => fileInput.current?.click()}>
                      {uploading ? "Uploading" : "Add photos"}
                    </Button>
                    <p className="pf-jw-count" data-testid="photos-count" data-met={photosMet}>
                      {photos.length} of {photoNeed} photos needed
                    </p>
                    <InlineError>{photoError}</InlineError>
                  </>
                )}
              </section>

              {hardware ? (
                <div className="pf-jw-section">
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

              {bannerError ? <Callout tone="error" live className="pf-jw-callout">{bannerError}</Callout> : null}
              <ActionBar className="pf-jw-actions" label="Save">
                <p className="pf-jw-saved" role="status" aria-live="polite" data-testid="save-status">
                  {status}
                </p>
                <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving" disabled={uploading}>
                  {entry ? "Save changes" : "Save journal entry"}
                </Button>
              </ActionBar>
            </form>
          </Panel>

          <PfModal
            open={removeId !== null}
            onClose={() => {
              setRemoveId(null);
              // The Remove button is gone once the photo is, so focus goes to the Photos heading instead of the top of the page.
              if (removedRef.current) {
                removedRef.current = false;
                photosHeading.current?.focus();
              }
            }}
            title="Remove photo"
            size="confirm"
            variant="danger"
            closeButton={false}
            initialFocus="button[data-cancel]"
            describedBy={`${ids.photoHint}-remove`}
            busy={removing}
          >
            <div className="pf-confirm-form">
              <div className="pf-confirm-body" id={`${ids.photoHint}-remove`}>
                <p>{`Remove photo ${photos.findIndex((photo) => photo.id === removeId) + 1} from this entry? The file is deleted and this cannot be undone.`}</p>
              </div>
              <div className="pf-confirm-actions">
                <Button data-cancel onClick={() => setRemoveId(null)} disabled={removing}>Cancel</Button>
                <Button variant="danger" onClick={() => removeId && void removePhoto(removeId)} loading={removing} loadingLabel="Removing">Remove it</Button>
              </div>
            </div>
          </PfModal>
        </>
      )}
    </div>
  );
}
