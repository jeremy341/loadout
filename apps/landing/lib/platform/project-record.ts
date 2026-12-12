export const AI_USE_CATEGORIES = [
  "no-ai",
  "research-explanation",
  "debugging",
  "autocomplete",
  "code-generation",
  "asset-generation",
  "other",
] as const;

export type AiUseCategory = (typeof AI_USE_CATEGORIES)[number];

export type ProjectRecordInput = Partial<{
  capabilityStatement: string | null;
  openSourceLicense: string | null;
  researchMode: boolean;
  aiUseCategories: AiUseCategory[];
  aiEstimatedPercent: number | null;
  aiGeneratedDescription: string | null;
}>;

export type ProjectRecordResult =
  | { ok: true; input: ProjectRecordInput }
  | { ok: false; field: string; message: string };

// Length limits for the builder's text. Provisional form limits, not plan values: the owner may change them.
export const CAPABILITY_STATEMENT_MAX = 500;
export const OPEN_SOURCE_LICENSE_MAX = 100;
export const AI_DESCRIPTION_MAX = 500;

const categorySet: ReadonlySet<string> = new Set(AI_USE_CATEGORIES);
const fail = (field: string, message: string): ProjectRecordResult => ({ ok: false, field, message });

function optionalText(raw: unknown, label: string, max: number): { ok: true; value: string | null } | { ok: false; message: string } {
  if (typeof raw !== "string") return { ok: false, message: `Enter ${label} as text.` };
  const value = raw.trim();
  if (value.length > max) return { ok: false, message: `Keep ${label} to ${max} characters or fewer.` };
  return { ok: true, value: value || null };
}

// A whole number typed by a builder: digits only, so "1e2", "0x10", "5." and "+5" are refused rather than read as numbers.
function percent(raw: unknown): { ok: true; value: number | null } | { ok: false; message: string } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : null;
  if (text === "") return { ok: true, value: null };
  if (text === null || !/^\d{1,3}$/.test(text) || Number(text) > 100) {
    return { ok: false, message: "Enter a whole percentage from 0 to 100." };
  }
  return { ok: true, value: Number(text) };
}

function researchMode(raw: unknown): { ok: true; value: boolean } | { ok: false; message: string } {
  if (raw === true || raw === "on" || raw === "true") return { ok: true, value: true };
  if (raw === false || raw === null || raw === "" || raw === "false" || raw === undefined) return { ok: true, value: false };
  return { ok: false, message: "Choose whether this is a Research Mode project." };
}

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

function aiUseCategories(raw: unknown): Parsed<AiUseCategory[]> {
  if (!Array.isArray(raw) || raw.some((value) => typeof value !== "string" || !categorySet.has(value))) {
    return { ok: false, message: "Choose from the listed AI-use categories." };
  }
  return { ok: true, value: [...new Set(raw as AiUseCategory[])] };
}

type RecordFields = {
  capabilityStatement?: unknown;
  openSourceLicense?: unknown;
  researchMode?: unknown;
  researchModePresent?: boolean;
  aiUseCategories?: unknown;
  aiEstimatedPercent?: unknown;
  aiGeneratedDescription?: unknown;
};

// One rule per saved field, checked in this order. A rule applies only when its field is present in the form.
type FieldRule = { field: keyof ProjectRecordInput; present: (raw: RecordFields) => boolean; read: (raw: RecordFields) => Parsed<unknown> };

const FIELD_RULES: readonly FieldRule[] = [
  { field: "capabilityStatement", present: (raw) => raw.capabilityStatement !== undefined, read: (raw) => optionalText(raw.capabilityStatement, "the Capability Statement", CAPABILITY_STATEMENT_MAX) },
  { field: "openSourceLicense", present: (raw) => raw.openSourceLicense !== undefined, read: (raw) => optionalText(raw.openSourceLicense, "the open-source licence", OPEN_SOURCE_LICENSE_MAX) },
  { field: "researchMode", present: (raw) => raw.researchModePresent === true, read: (raw) => researchMode(raw.researchMode) },
  { field: "aiUseCategories", present: (raw) => raw.aiUseCategories !== undefined, read: (raw) => aiUseCategories(raw.aiUseCategories) },
  { field: "aiEstimatedPercent", present: (raw) => raw.aiEstimatedPercent !== undefined, read: (raw) => percent(raw.aiEstimatedPercent) },
  { field: "aiGeneratedDescription", present: (raw) => raw.aiGeneratedDescription !== undefined, read: (raw) => optionalText(raw.aiGeneratedDescription, "the AI-generated-work description", AI_DESCRIPTION_MAX) },
];

// Parses only fields actually present in a form, so an older caller cannot clear a newer value by omission.
export function checkProjectRecordInput(raw: RecordFields): ProjectRecordResult {
  const input: Record<string, unknown> = {};
  for (const rule of FIELD_RULES) {
    if (!rule.present(raw)) continue;
    const checked = rule.read(raw);
    if (!checked.ok) return fail(rule.field, checked.message);
    input[rule.field] = checked.value;
  }
  return { ok: true, input: input as ProjectRecordInput };
}
