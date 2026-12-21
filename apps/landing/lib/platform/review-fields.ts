// Review fields: questions the owners add to the review form, an idea from Ari's custom review fields (principles only, no
// code). This file is the pure part: what a field may look like, which fields a ship is asked, and how a verdict's answers are
// read. Storage is review-fields-data.ts.

export const REVIEW_FIELD_KINDS = ["checkbox", "text", "number", "select"] as const;
export type ReviewFieldKind = (typeof REVIEW_FIELD_KINDS)[number];

export const LABEL_MAX = 80;
export const HELP_MAX = 240;
export const OPTION_MAX = 60;
export const OPTIONS_MAX = 12;
export const ANSWER_MAX = 500;
export const FIELDS_MAX = 20;
// The form posts each answer under this prefix and the field's id.
export const FIELD_PREFIX = "field_";

export type ReviewField = {
  id: string;
  label: string;
  help: string;
  kind: ReviewFieldKind;
  options: string[];
  required: boolean;
  tracks: string[];
  position: number;
  archived: boolean;
};

export type FieldDraft = Pick<ReviewField, "label" | "help" | "kind" | "options" | "required" | "tracks">;

// One answer as the audit row keeps it: the label as it read at the verdict, so a renamed or archived field never changes it.
export type FieldAnswer = { id: string; label: string; kind: ReviewFieldKind; value: string };

type Checked<T> = { ok: true; value: T } | { ok: false; message: string; field?: string };

export function isFieldKind(value: string): value is ReviewFieldKind {
  return (REVIEW_FIELD_KINDS as readonly string[]).includes(value);
}

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

// Options come one a line from the settings form. Blank lines and repeats go; order stays as written.
export function optionsFromText(raw: string): string[] {
  return [...new Set(raw.split(/\r?\n/).map(oneLine).filter(Boolean))];
}

type DraftInput = { label: string; help: string; kind: string; options: string[]; required: boolean; tracks: string[] };
const refuse = (message: string, field: string) => ({ ok: false as const, message, field });

function checkText(input: DraftInput): Checked<{ label: string; help: string }> {
  const label = oneLine(input.label);
  const help = oneLine(input.help);
  if (!label) return refuse("Give the field a label.", "label");
  if (label.length > LABEL_MAX) return refuse(`Keep the label under ${LABEL_MAX} characters.`, "label");
  if (help.length > HELP_MAX) return refuse(`Keep the help text under ${HELP_MAX} characters.`, "help");
  return { ok: true, value: { label, help } };
}

// A choice field's options: two to OPTIONS_MAX different ones, each short. Other types keep none.
function checkOptions(kind: ReviewFieldKind, raw: string[]): Checked<string[]> {
  if (kind !== "select") return { ok: true, value: [] };
  const options = raw.map(oneLine).filter(Boolean);
  if (options.length < 2) return refuse("A choice field needs at least two options.", "options");
  if (options.length > OPTIONS_MAX) return refuse(`A choice field can have at most ${OPTIONS_MAX} options.`, "options");
  if (options.some((option) => option.length > OPTION_MAX)) return refuse(`Keep each option under ${OPTION_MAX} characters.`, "options");
  if (new Set(options).size !== options.length) return refuse("Each option must be different.", "options");
  return { ok: true, value: options };
}

export function checkFieldDraft(input: DraftInput, knownTracks: readonly string[]): Checked<FieldDraft> {
  const text = checkText(input);
  if (!text.ok) return text;
  if (!isFieldKind(input.kind)) return refuse("Pick a field type.", "kind");
  const options = checkOptions(input.kind, input.options);
  if (!options.ok) return options;
  const tracks = [...new Set(input.tracks)];
  if (tracks.some((track) => !knownTracks.includes(track))) return refuse("That track is not known.", "tracks");
  return { ok: true, value: { ...text.value, kind: input.kind, options: options.value, required: input.required, tracks } };
}

const forTrack = (field: ReviewField, track: string | null): boolean => field.tracks.length === 0 || field.tracks.includes(track ?? "");

// The live fields a ship is asked, in order: those for every track, and those for the ship's own track.
export function fieldsForTrack(fields: readonly ReviewField[], track: string | null): ReviewField[] {
  return fields
    .filter((field) => !field.archived)
    .filter((field) => forTrack(field, track))
    .sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));
}

const NUMBER = /^-?\d+(\.\d+)?$/;

// Whether a typed answer fits its field, by type. A blank answer always fits; whether it may be blank is readFieldAnswers' rule.
const FITS: Record<Exclude<ReviewFieldKind, "checkbox">, (field: ReviewField, value: string) => string | null> = {
  text: () => null,
  number: (field, value) => (NUMBER.test(value) ? null : `"${field.label}" needs a number.`),
  select: (field, value) => (field.options.includes(value) ? null : `Pick one of the options for "${field.label}".`),
};

function answerOf(field: ReviewField, raw: string): Checked<string> {
  const value = raw.trim();
  if (field.kind === "checkbox") return { ok: true, value: value === "1" || value === "on" ? "yes" : "" };
  if (!value) return { ok: true, value: "" };
  const problem = value.length > ANSWER_MAX ? `Keep "${field.label}" under ${ANSWER_MAX} characters.` : FITS[field.kind](field, value);
  if (problem) return refuse(problem, `${FIELD_PREFIX}${field.id}`);
  return { ok: true, value: field.kind === "text" ? value.replace(/\r\n/g, "\n") : value };
}

// Reads every asked field's answer from a verdict. A required field must be answered to approve (a checkbox ticked); other
// verdicts never need one, since a reviewer sending a ship back may not have looked that far. Unanswered fields are left out.
export function readFieldAnswers(asked: readonly ReviewField[], get: (name: string) => string, approving: boolean): Checked<FieldAnswer[]> {
  const answers: FieldAnswer[] = [];
  for (const field of asked) {
    const answer = answerOf(field, get(`${FIELD_PREFIX}${field.id}`));
    if (!answer.ok) return answer;
    const needed = approving && field.required;
    if (!answer.value && needed) return refuse(missingMessage(field), `${FIELD_PREFIX}${field.id}`);
    if (answer.value) answers.push({ id: field.id, label: field.label, kind: field.kind, value: answer.value });
  }
  return { ok: true, value: answers };
}

const missingMessage = (field: ReviewField): string => (field.kind === "checkbox" ? `Tick "${field.label}" to approve.` : `Answer "${field.label}" to approve.`);

const isText = (value: unknown): value is string => typeof value === "string";

function answerFrom(item: unknown): FieldAnswer | null {
  if (typeof item !== "object" || item === null) return null;
  const { id, label, kind, value } = item as Record<string, unknown>;
  if (![id, label, kind, value].every(isText)) return null;
  const answerKind = String(kind);
  return isFieldKind(answerKind) ? { id: String(id), label: String(label), kind: answerKind, value: String(value) } : null;
}

// Answers as an old audit row kept them. Anything malformed is dropped, so a bad row never breaks the history.
export function answersFromAudit(raw: unknown): FieldAnswer[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => answerFrom(item) ?? []);
}
