"use server";
// The Content group's server actions (shop, item details, events, forms, Show & Tell, community goals). Same names and call
// shapes as Pixl's app/actions.ts. Sample-only edits stay in the in-memory store; events, forms, and Community Goals use the
// real database where their pages promise a saved change. No Slack, image upload or other service is called. Re-exported from ./actions.ts.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sampleActionRefusal } from "../lib/sample/availability";
import { refererClean, withNotice } from "../lib/sample/referer";
import { requirePage } from "../lib/guard";
import { MAX_ORE_PRICE, parseOrePrice } from "../lib/amounts";
import { serializeGroups } from "../lib/shopOptions";
import type { FormState } from "@/lib/platform/actions";
import { databaseConfigured } from "@/lib/platform/db";
import { readViewer } from "@/lib/platform/session";
import {
  checkCommunityGoalDraft,
  createDbCommunityGoal,
  createDbEvent,
  decideDbSubmission,
  deleteDbCommunityGoal,
  deleteDbGoalLevel,
  saveDbGoalLevel,
  deleteDbEvent,
  FORM_QUESTIONS_MAX,
  formExists,
  saveDbFormConfig,
  setDbSubmissionInterest,
  stopDbEvent,
  updateDbCommunityGoal,
  type CommunityGoalDraft,
} from "@/lib/platform/content-data";
import {
  content,
  EVENT_TYPES,
  nextContentId,
  SAMPLE_ACTOR,
  SHOP_CATEGORIES,
  shippableProjects,
  type PersonalShopItem,
  type ShopCategory,
  type ShopCsvRow,
} from "../lib/sample/content-data";

export type { ShopCsvRow };

const refresh = (): void => revalidatePath("/", "layout");
const actor = (): string => SAMPLE_ACTOR;
const num = (data: FormData, key: string): number => Number(data.get(key) ?? 0);
const text = (data: FormData, key: string, max: number): string => String(data.get(key) ?? "").trim().slice(0, max);

// The signed-in person's Person id: the database keeps it as the creator or the decider. The session handle is a sample id, not one.
const personId = async (): Promise<string> => (await readViewer())?.id ?? "";

// Database ids are cuids; the in-memory sample rows keep numeric ids. A numeric id always goes to the sample store.
const isSampleId = (id: string): boolean => /^\d+$/.test(id);

// Writes for events and forms go to the database when one is configured. Without one, the in-memory sample takes the write in
// development only; production refuses rather than report a save that did not happen.
function writeTarget(): "db" | "sample" {
  if (databaseConfigured()) return "db";
  if (process.env.NODE_ENV === "development") return "sample";
  throw new Error("No database is connected, so nothing was saved.");
}

const TRACKS = ["Tools", "Systems", "Compute", "Hardware"];
// The tracks an item relates to, from the form's ticked boxes. None ticked means General.
const readTracks = (data: FormData): string[] => [...new Set(data.getAll("tracks").map(String))].filter((track) => TRACKS.includes(track));

function readCategory(raw: string): ShopCategory {
  return (SHOP_CATEGORIES as readonly string[]).includes(raw) ? (raw as ShopCategory) : "other";
}

function readOptions(raw: string): string[] {
  const s = raw.trim();
  if (!s) return [];
  if (s.startsWith("[")) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) {
        return serializeGroups(
          parsed.map((g) => ({ name: String(g?.name ?? ""), choices: Array.isArray(g?.choices) ? g.choices.map(String) : [] })),
        );
      }
    } catch {
      /* fall through to the comma list */
    }
  }
  return serializeGroups([{ name: "", choices: s.split(",") }]);
}

function shopItemError(message: string): never {
  redirect(`/shop?shopError=${encodeURIComponent(message)}`);
}

const PRICE_ERROR = `Enter a price in whole Ore, from 0 to ${MAX_ORE_PRICE.toLocaleString("en-GB")}.`;

// ---- Shop ----
// The catalogue here is a sample held in memory, so production never writes to it.
function refuseProductionShopWrite(refuse: (message: string) => void): void {
  const message = sampleActionRefusal();
  if (message) refuse(message);
}

export async function addShopItem(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(shopItemError);
  const name = text(formData, "name", 60);
  const description = text(formData, "description", 300);
  const price = parseOrePrice(formData.get("price"));
  const options = readOptions(String(formData.get("options") ?? ""));
  const category = readCategory(String(formData.get("category") ?? ""));
  if (!name) return;
  if (price === null) shopItemError(PRICE_ERROR);
  if (content.shop.some((r) => r.name === name)) shopItemError(`${name} is already in the shop.`);
  const position = content.shop.reduce((m, r) => Math.max(m, r.position), 0) + 1;
  content.shop.push({
    id: nextContentId(),
    name,
    description,
    price,
    image_url: "",
    options,
    active: true,
    position,
    created_by: actor(),
    created_at: new Date().toISOString(),
    region: "ALL",
    unlock_xp: 0,
    category,
    tracks: readTracks(formData),
    unlock_trial_ids: [],
    manual_locked: false,
    lock_note: "",
    beacon_locked: false,
    discount_percent: 0,
    reserved_user_id: null,
    price_source_url: "",
    alt_source_url: null,
    config_options: null,
  });
  refresh();
}

export async function updateShopItem(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(shopItemError);
  const id = num(formData, "id");
  const row = content.shop.find((r) => r.id === id);
  if (!row) return;
  const name = text(formData, "name", 60);
  if (!name) shopItemError("An item needs a name.");
  if (content.shop.some((r) => r.id !== id && r.name === name)) shopItemError(`${name} is already in the shop.`);
  const price = parseOrePrice(formData.get("price"));
  if (price === null) shopItemError(PRICE_ERROR);
  Object.assign(row, {
    name,
    description: text(formData, "description", 300),
    price,
    options: readOptions(String(formData.get("options") ?? "")),
    category: readCategory(String(formData.get("category") ?? "")),
    tracks: readTracks(formData),
    manual_locked: formData.get("manual_locked") === "1",
    lock_note: text(formData, "lock_note", 300),
  });
  refresh();
}

// The supplier reference for one item: the Ore price (one, the same everywhere) and the links the team priced it from.
export async function updateShopItemDetails(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(shopItemError);
  const row = content.shop.find((r) => r.id === num(formData, "id"));
  if (!row) return;
  const price = formData.get("price");
  if (price != null) {
    const parsed = parseOrePrice(price);
    if (parsed === null) shopItemError(PRICE_ERROR);
    row.price = parsed;
  }
  const source = formData.get("source");
  if (typeof source === "string") row.price_source_url = source.trim().slice(0, 500);
  const alt = formData.get("alt_source");
  if (typeof alt === "string") row.alt_source_url = alt.trim().slice(0, 500) || null;
  refresh();
}

export async function toggleShopItem(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(shopItemError);
  const id = num(formData, "id");
  const active = String(formData.get("active") ?? "") === "1";
  const row = content.shop.find((r) => r.id === id);
  if (!row) return;
  row.active = active;
  refresh();
}

export async function deleteShopItem(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(shopItemError);
  const id = num(formData, "id");
  if (!id) return;
  content.shop = content.shop.filter((r) => r.id !== id);
  content.stock.delete(id);
  refresh();
}

export async function checkShopItemsConflicts(rows: ShopCsvRow[]): Promise<Record<string, { id: number; price: number; description: string }>> {
  await requirePage("owner");
  const out: Record<string, { id: number; price: number; description: string }> = {};
  for (const r of rows) {
    const hit = content.shop.find((s) => s.name === r.name);
    if (hit) out[r.key] = { id: hit.id, price: hit.price, description: hit.description };
  }
  return out;
}

export async function commitShopItemsCsv(
  rows: ShopCsvRow[],
  conflicts: Record<string, number>,
  resolutions: Record<string, "replace" | "skip">,
): Promise<{ added: number; replaced: number; skipped: number; errors: string[] }> {
  await requirePage("owner");
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  const errors: string[] = [];
  const refusal = sampleActionRefusal();
  if (refusal) return { added, replaced, skipped, errors: [refusal] };
  for (const r of rows) {
    const name = r.name.trim().slice(0, 60);
    if (!name) {
      errors.push(`Row ${r.key}: a name is required.`);
      continue;
    }
    const price = parseOrePrice(r.price);
    if (price === null) {
      errors.push(`Row ${r.key}: the price must be whole Ore from 0 to ${MAX_ORE_PRICE.toLocaleString("en-GB")}.`);
      continue;
    }
    const existingId = conflicts[r.key];
    if (existingId) {
      if (resolutions[r.key] !== "replace") {
        skipped += 1;
        continue;
      }
      const row = content.shop.find((s) => s.id === existingId);
      if (row) {
        Object.assign(row, { price, description: r.description.slice(0, 300), options: readOptions(r.options) });
        replaced += 1;
        continue;
      }
    }
    content.shop.push({
      id: nextContentId(),
      name,
      description: r.description.slice(0, 300),
      price,
      image_url: "",
      options: readOptions(r.options),
      active: true,
      position: content.shop.reduce((m, s) => Math.max(m, s.position), 0) + 1,
      created_by: actor(),
      created_at: new Date().toISOString(),
      region: "ALL",
      unlock_xp: 0,
      category: "other",
      tracks: [],
      unlock_trial_ids: [],
      manual_locked: false,
      lock_note: "",
      beacon_locked: false,
      discount_percent: 0,
      reserved_user_id: null,
      price_source_url: "",
      alt_source_url: null,
      config_options: null,
    });
    added += 1;
  }
  refresh();
  return { added, replaced, skipped, errors };
}

function personalItemError(message: string): never {
  redirect(`/shop?personalError=${encodeURIComponent(message)}`);
}

export async function createPersonalShopItem(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(personalItemError);
  const name = text(formData, "name", 60);
  const builder = text(formData, "builder", 80);
  const price = parseOrePrice(formData.get("price"));
  if (!name) personalItemError("Give the item a name.");
  if (!builder) personalItemError("Name the builder this item is for.");
  if (price === null || price <= 0) personalItemError(`Give the item a price above 0 and up to ${MAX_ORE_PRICE.toLocaleString("en-GB")} Ore.`);
  const item: PersonalShopItem = {
    id: nextContentId(),
    name,
    description: text(formData, "description", 300),
    price,
    image_url: "",
    options: readOptions(String(formData.get("options") ?? "")),
    active: formData.get("active") === "1",
    position: 0,
    created_by: actor(),
    created_at: new Date().toISOString(),
    region: "ALL",
    unlock_xp: 0,
    category: "other",
    tracks: [],
    unlock_trial_ids: [],
    manual_locked: false,
    lock_note: "",
    beacon_locked: false,
    discount_percent: 0,
    reserved_user_id: `u-${builder}`,
    price_source_url: "",
    alt_source_url: null,
    config_options: null,
    owner: { id: `u-${builder}`, display_name: builder, slack_id: builder },
    purchase: null,
  };
  content.personal.unshift(item);
  refresh();
}

export async function setPersonalShopItemActive(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(personalItemError);
  const item = content.personal.find((i) => i.id === num(formData, "id"));
  if (!item) return;
  item.active = formData.get("active") === "1";
  refresh();
}

export async function deletePersonalShopItem(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShopWrite(personalItemError);
  const id = num(formData, "id");
  const item = content.personal.find((i) => i.id === id);
  if (!item) return;
  if (item.purchase) personalItemError(`"${item.name}" has orders on it, hide it instead of deleting it.`);
  content.personal = content.personal.filter((i) => i.id !== id);
  refresh();
}

// ---- Events ----

export async function createEvent(formData: FormData): Promise<void> {
  await requirePage("owner");
  const type = String(formData.get("type") ?? "");
  const fail = (msg: string): never => redirect(`/events?error=${encodeURIComponent(msg)}`);
  if (!(type in EVENT_TYPES)) fail("Pick an event type.");
  const name = text(formData, "name", 100);
  if (!name) fail("Give the event a name builders will see.");
  const startsRaw = text(formData, "startsAt", 40);
  const endsRaw = text(formData, "endsAt", 40);
  const starts = startsRaw ? new Date(startsRaw + "Z") : new Date();
  const ends = new Date(endsRaw + "Z");
  if (!endsRaw || isNaN(ends.getTime())) fail("An end time is required.");
  if (isNaN(starts.getTime()) || ends <= starts) fail("The event must end after it starts.");
  if (writeTarget() === "db") {
    let error = "";
    try {
      await createDbEvent({ name, note: text(formData, "note", 500), startsAt: starts, endsAt: ends }, await personId());
    } catch (e) {
      error = e instanceof Error ? e.message : "Could not save the event.";
    }
    if (error) fail(error);
    refresh();
    redirect("/events?created=1");
  }
  content.events.push({
    id: String(nextContentId()),
    type,
    name,
    config: { note: text(formData, "note", 500) },
    starts_at: starts.toISOString(),
    ends_at: ends.toISOString(),
    created_by: actor(),
    stopped_at: null,
    created_at: new Date().toISOString(),
  });
  refresh();
  redirect("/events?created=1");
}

// A write the database rules refuse (already stopped, already decided by another owner) is said on the page, as createEvent does.
async function writeOrExplain(page: "/events" | "/forms", write: () => Promise<void>): Promise<void> {
  let error = "";
  try {
    await write();
  } catch (e) {
    error = e instanceof Error && e.message ? e.message : "Could not save the change.";
  }
  if (error) redirect(withNotice(page, "error", error));
  refresh();
}

// A stop sets the event's stopped time, and leaves its end alone (lib/platform/content-data.ts). An event that is already stopped is refused.
const eventNotice = (kind: "ok" | "error", message: string): never => redirect(withNotice("/events", kind, message));

export async function stopEvent(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = text(formData, "id", 64);
  if (writeTarget() === "db" && !isSampleId(id)) {
    const by = await personId();
    let problem = "";
    try {
      await stopDbEvent(id, by);
    } catch (error) {
      problem = error instanceof Error && error.message ? error.message : "The event could not be stopped.";
    }
    if (problem) eventNotice("error", problem);
  } else {
    const event = content.events.find((e) => e.id === id);
    if (event && !event.stopped_at) event.stopped_at = new Date().toISOString();
  }
  refresh();
  eventNotice("ok", "Event stopped.");
}

export async function deleteEvent(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = text(formData, "id", 64);
  if (writeTarget() === "db" && !isSampleId(id)) {
    let problem = "";
    try {
      await deleteDbEvent(id, await personId());
    } catch (error) {
      problem = error instanceof Error && error.message ? error.message : "The event could not be deleted.";
    }
    if (problem) eventNotice("error", problem);
  } else {
    content.events = content.events.filter((e) => e.id !== id);
  }
  refresh();
  eventNotice("ok", "Event deleted.");
}

// ---- Forms ----

type QuestionCheck = { ok: true; questions: { key: string; label: string }[] } | { ok: false; message: string };

// Rows left completely blank are the editor's spare rows and are dropped. A row with only one half filled, a repeated key or
// more rows than the limit is refused with a message, rather than dropped without a word.
function checkFormQuestions(raw: string): QuestionCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, message: "The questions could not be read. Reload the page and try again." };
  }
  if (!Array.isArray(parsed)) return { ok: false, message: "The questions could not be read. Reload the page and try again." };
  const questions: { key: string; label: string }[] = [];
  const seen = new Set<string>();
  for (const [index, q] of parsed.entries()) {
    const key = String(q?.key ?? "").trim().slice(0, 50);
    const label = String(q?.label ?? "").trim().slice(0, 300);
    if (!key && !label) continue;
    const row = `Question ${index + 1}`;
    if (!key) return { ok: false, message: `${row} needs a key.` };
    if (!label) return { ok: false, message: `${row} needs the question text.` };
    if (seen.has(key)) return { ok: false, message: `${row} repeats the key "${key}". Each key must be unique.` };
    seen.add(key);
    questions.push({ key, label });
  }
  if (questions.length > FORM_QUESTIONS_MAX) return { ok: false, message: `A form can have at most ${FORM_QUESTIONS_MAX} questions.` };
  return { ok: true, questions };
}

// The form editor's save. It returns a FormState (useActionState) so the editor can say what was refused or that it saved.
export async function saveFormConfigState(_prev: FormState, formData: FormData): Promise<FormState> {
  await requirePage("owner");
  const formKey = text(formData, "formKey", 50);
  if (!/^[a-z0-9_-]{1,50}$/.test(formKey)) return { status: "error", message: "The form key must be 1 to 50 lowercase letters, numbers, dashes or underscores." };
  const closeRaw = text(formData, "closeAt", 40);
  // The editor's field has no zone and is labelled UTC, so it is read as UTC whatever zone the server is in.
  const close = closeRaw ? new Date(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(closeRaw) ? `${closeRaw}Z` : closeRaw) : null;
  if (close && isNaN(close.getTime())) return { status: "error", field: "closeAt", message: "The closing time is not a valid date." };
  const checked = checkFormQuestions(String(formData.get("questionsJson") ?? "[]"));
  if (!checked.ok) return { status: "error", field: "questions", message: checked.message };
  const next = {
    form_key: formKey,
    title: text(formData, "title", 200),
    description: text(formData, "description", 2000),
    questions: checked.questions,
    close_at: close ? close.toISOString() : null,
    updated_by: actor(),
    updated_at: new Date().toISOString(),
  };
  try {
    if (writeTarget() === "db") {
      await saveDbFormConfig(
        {
          formKey,
          title: next.title,
          description: next.description,
          questions: next.questions,
          closeAt: next.close_at ? new Date(next.close_at) : null,
        },
        await personId(),
      );
    } else {
      const at = content.configs.findIndex((c) => c.form_key === formKey);
      if (at >= 0) content.configs[at] = next;
      else content.configs.push(next);
    }
  } catch (error) {
    return { status: "error", message: error instanceof Error && error.message ? error.message : "The form could not be saved." };
  }
  refresh();
  return { status: "saved", message: "Saved." };
}

// The "New form" box on the Forms page. It only creates an empty form; the editor saves everything after that.
export async function createFormConfig(formData: FormData): Promise<void> {
  await requirePage("owner");
  const formKey = text(formData, "formKey", 50);
  const back = (kind: "ok" | "error", message: string): never => redirect(withNotice("/forms", kind, message));
  if (!/^[a-z0-9_-]{1,50}$/.test(formKey)) back("error", "The form key must be 1 to 50 lowercase letters, numbers, dashes or underscores.");
  const empty = { form_key: formKey, title: "", description: "", questions: [], close_at: null, updated_by: actor(), updated_at: new Date().toISOString() };
  let problem = "";
  try {
    if (writeTarget() === "db") {
      await saveDbFormConfig({ formKey, title: "", description: "", questions: [], closeAt: null }, await personId(), new Date(), true);
    } else if (content.configs.some((c) => c.form_key === formKey)) {
      problem = formExists(formKey);
    } else {
      content.configs.push(empty);
    }
  } catch (error) {
    problem = error instanceof Error && error.message ? error.message : "The form could not be created.";
  }
  if (problem) back("error", problem);
  refresh();
  back("ok", `Form "${formKey}" created. Add its questions under Form settings.`);
}

// Each form action answers with a notice on the page it came from, so a decision is never silent. A refusal from the database
// (already decided, gone) is shown in the same place instead of the error page.
async function formNotice(kind: "ok" | "error", message: string): Promise<never> {
  return redirect(withNotice(await refererClean("/forms"), kind, message));
}

const problemOf = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

export async function decideFormSubmission(formData: FormData): Promise<void> {
  await requirePage("owner");
  const decision = String(formData.get("decision") ?? "");
  const id = text(formData, "id", 64);
  if (decision !== "accepted" && decision !== "rejected") return;
  const word = decision === "accepted" ? "Accepted" : "Rejected";
  if (writeTarget() === "db" && !isSampleId(id)) {
    const by = await personId();
    let problem = "";
    try {
      await decideDbSubmission(id, decision, text(formData, "note", 1000), by);
    } catch (error) {
      problem = problemOf(error, "The decision could not be saved.");
    }
    if (problem) return formNotice("error", problem);
    refresh();
    return formNotice("ok", `${word}. The builder is told the decision, with your note if you wrote one.`);
  }
  const row = content.submissions.find((s) => s.id === id);
  if (!row) return formNotice("error", "That submission does not exist.");
  Object.assign(row, { status: decision, decided_by: actor(), decided_at: new Date().toISOString(), decision_note: text(formData, "note", 1000) });
  refresh();
  return formNotice("ok", `${word}. This is a sample submission, so nothing was sent.`);
}

export async function markFormSubmissionInteresting(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = text(formData, "id", 64);
  const note = text(formData, "note", 1000);
  if (writeTarget() === "db" && !isSampleId(id)) {
    const by = await personId();
    let problem = "";
    try {
      await setDbSubmissionInterest(id, true, by, new Date(), note);
    } catch (error) {
      problem = problemOf(error, "The submission could not be kept.");
    }
    if (problem) return formNotice("error", problem);
    refresh();
    return formNotice("ok", "Kept for later. The builder is told they passed the first look. Your note is saved for staff.");
  }
  const row = content.submissions.find((s) => s.id === id);
  if (!row || row.status !== "pending") return formNotice("error", "Only a pending submission can be kept.");
  Object.assign(row, { interesting_at: new Date().toISOString(), interesting_by: actor(), interesting_note: note });
  refresh();
  return formNotice("ok", "Kept for later. This is a sample submission, so nothing was sent.");
}

export async function unmarkFormSubmissionInteresting(formData: FormData): Promise<void> {
  await requirePage("owner");
  const id = text(formData, "id", 64);
  if (writeTarget() === "db" && !isSampleId(id)) {
    const by = await personId();
    await writeOrExplain("/forms", () => setDbSubmissionInterest(id, false, by));
    return;
  }
  const row = content.submissions.find((s) => s.id === id);
  if (!row) return;
  Object.assign(row, { interesting_at: null, interesting_by: "" });
  refresh();
}

// ---- Show & Tell ----
// Staff rounds are a sample exercise held in memory, so production never acts on them.
function refuseProductionShowWrite(): void {
  const message = sampleActionRefusal();
  if (message) redirect(`/show-n-tell?error=${encodeURIComponent(message)}`);
}

export async function createShowNTellRound(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShowWrite();
  const title = text(formData, "title", 120);
  if (!title) return;
  content.rounds.push({ id: nextContentId(), title, is_open: false, opened_at: null, closed_at: null, created_by: actor(), created_at: new Date().toISOString() });
  refresh();
}

export async function openShowNTellRound(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShowWrite();
  const id = num(formData, "id");
  const round = content.rounds.find((r) => r.id === id);
  if (!round) return;
  const now = new Date().toISOString();
  for (const r of content.rounds) if (r.is_open) Object.assign(r, { is_open: false, closed_at: now });
  Object.assign(round, { is_open: true, opened_at: now, closed_at: null });
  refresh();
}

export async function closeShowNTellRound(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShowWrite();
  const round = content.rounds.find((r) => r.id === num(formData, "id"));
  if (round) Object.assign(round, { is_open: false, closed_at: new Date().toISOString() });
  refresh();
}

export async function addShowNTellEntry(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShowWrite();
  const roundId = num(formData, "roundId");
  const projectId = num(formData, "projectId");
  if (!roundId || !projectId) return;
  if (content.entries.some((e) => e.round_id === roundId && e.project_id === projectId)) return;
  const project = shippableProjects().find((p) => p.id === projectId);
  content.entries.push({ id: nextContentId(), round_id: roundId, project_id: projectId, added_by: actor(), project_name: project?.name ?? `Project #${projectId}`, project_owner: project?.owner ?? "", vote_count: 0, voters: [] });
  refresh();
}

export async function addCustomShowNTellEntry(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShowWrite();
  const roundId = num(formData, "roundId");
  const customName = text(formData, "customName", 120);
  if (!roundId || !customName) return;
  content.entries.push({ id: nextContentId(), round_id: roundId, project_id: null, added_by: actor(), project_name: customName, project_owner: "", vote_count: 0, voters: [] });
  refresh();
}

export async function removeShowNTellEntry(formData: FormData): Promise<void> {
  await requirePage("owner");
  refuseProductionShowWrite();
  const id = num(formData, "id");
  content.entries = content.entries.filter((e) => e.id !== id);
  refresh();
}

// ---- Community Goals ----

const goalsError = (message: string): never => redirect(`/community-goals?error=${encodeURIComponent(message)}`);

function goalTextField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function goalIntegerField(formData: FormData, key: string): number {
  const raw = goalTextField(formData, key);
  return /^-?\d+$/.test(raw) ? Number(raw) : Number.NaN;
}

function goalDateField(formData: FormData, key: string): Date | null {
  const raw = goalTextField(formData, key);
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return new Date(Number.NaN);
  const date = new Date(`${raw}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw ? new Date(Number.NaN) : date;
}

function communityGoalDraft(formData: FormData): CommunityGoalDraft {
  return {
    key: goalTextField(formData, "key"),
    title: goalTextField(formData, "title"),
    body: goalTextField(formData, "body"),
    current: goalIntegerField(formData, "current"),
    target: goalIntegerField(formData, "target"),
    endsAt: goalDateField(formData, "endsAt"),
    closedAt: goalDateField(formData, "closedAt"),
    metric: (goalTextField(formData, "metric") || "manual") as CommunityGoalDraft["metric"],
    track: goalTextField(formData, "track") || null,
    startsAt: goalDateField(formData, "startsAt"),
  };
}

function validCommunityGoalDraft(formData: FormData): CommunityGoalDraft {
  const draft = communityGoalDraft(formData);
  const check = checkCommunityGoalDraft(draft);
  if (!check.ok) goalsError(check.reason);
  return draft;
}

function goalWriteMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  // Messages written for the desk; anything else (a database error) is not shown.
  if (/^(That goal |That Community Goal |That reward level |A reward level |A goal holds |A level is |Write the reward )/.test(message)) return message;
  return "The goal could not be saved. Check the fields and try again.";
}

function requireGoalDatabase(): void {
  if (!databaseConfigured()) goalsError("The database is not connected, so nothing was saved.");
}

function requiredGoalId(formData: FormData): string {
  const id = goalTextField(formData, "id");
  if (!id || id.length > 128) goalsError("Choose a Community Goal.");
  return id;
}

export async function createCommunityGoal(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  requireGoalDatabase();
  const input = validCommunityGoalDraft(formData);
  try {
    await createDbCommunityGoal(input, access.session.personId);
  } catch (error) {
    goalsError(goalWriteMessage(error));
  }
  refresh();
  redirect("/community-goals?saved=1");
}

export async function updateCommunityGoal(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  requireGoalDatabase();
  const id = requiredGoalId(formData);
  const input = validCommunityGoalDraft(formData);
  try {
    await updateDbCommunityGoal(id, input, access.session.personId);
  } catch (error) {
    goalsError(goalWriteMessage(error));
  }
  refresh();
  redirect("/community-goals?saved=1");
}

export async function saveGoalLevel(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  requireGoalDatabase();
  const id = requiredGoalId(formData);
  const input = {
    levelId: goalTextField(formData, "levelId") || undefined,
    threshold: goalIntegerField(formData, "threshold"),
    reward: goalTextField(formData, "reward"),
  };
  try {
    await saveDbGoalLevel(id, input, access.session.personId);
  } catch (error) {
    goalsError(goalWriteMessage(error));
  }
  refresh();
  redirect("/community-goals?saved=1");
}

export async function deleteGoalLevel(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  requireGoalDatabase();
  const levelId = goalTextField(formData, "levelId");
  if (!levelId || levelId.length > 128) goalsError("Choose a reward level.");
  try {
    await deleteDbGoalLevel(levelId, access.session.personId);
  } catch (error) {
    goalsError(goalWriteMessage(error));
  }
  refresh();
  redirect("/community-goals?saved=1");
}

export async function deleteCommunityGoal(formData: FormData): Promise<void> {
  const access = await requirePage("owner");
  requireGoalDatabase();
  const id = requiredGoalId(formData);
  try {
    await deleteDbCommunityGoal(id, access.session.personId);
  } catch (error) {
    goalsError(goalWriteMessage(error));
  }
  refresh();
  redirect("/community-goals?saved=1");
}
