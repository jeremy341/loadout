// The ship gate: what a builder must have in place before a project can be submitted. Pure: no database, no clock of its own.
// The page draws the checklist from `items`; the server action refuses on `blockers`. Both come from this one function.
//
// API:
//   checkShip(project, journals, now, context?) -> { ok, blockers: [{ code, message }], items: [{ code, label, state, message }], readme }
//   SHIP_CODES                                   every code, in checklist order
//   BUILDER_CODES                                the codes only the dialog can clear (the attestation and the change note)
//   firstTriggerBlocker(result)                  -> the first blocker the dialog cannot clear, or null (disables the page button)
//   needsChangeNote(project)                     true when the ship must carry a change note
//   journalTextLength(body), journalTextNeeded(hours), DESCRIPTION_MIN
//
// Order: status, description, track, source, demo, project image (a blocker when uploads are on, else waiting), journal text (only when an entry is too short), update minimum (updates only), images (a blocker when uploads are on, else waiting), README,
// eligibility, mailing address, attestation, change note, Hackatime hour (not Hardware). Hardware needs one Lapse recording (pasted or from a linked
// Hackatime project) and the build files; a check waits when its source is unavailable. The image, the hour and the address are
// Pixl's ship rules; each blocks only when the builder can clear it here.
import { formatHours, journalOpen, journalTextLength, journalTextNeeded } from "./journal";
import { photosNeeded } from "./journal-writer";
import { checkLinkUrl } from "./profile";
import { TRACKS } from "./progress";
import { checkReadme, MIN_README_WORDS, type ReadmeGate } from "./readme";
import { checkDemoRules } from "./demo-rules";
import type { LinkVerdict, RepoVerdict } from "./link-check";
import { checkBuildMedia, checkHardwareFiles } from "./hardware-file-checks";
import { checkChangeNote, UPDATE_MIN_HOURS, updateMinimumMet } from "./review-rules";
import { canonicalStatus, isLocked } from "./ship";
import { LAPSE_HOSTS, validateLapseUrl } from "./lapse";

export const DESCRIPTION_MIN = 40;
// Pixl's floor for a software ship. Hardware has none.
export const HACKATIME_MIN_SECONDS = 3600;

export type ShipProject = {
  status: string;
  description: string | null;
  track: string | null;
  repoUrl: string | null;
  demoUrl: string | null;
  // True while an approved project is open for an update ship.
  isUpdate?: boolean;
  resubmitCount?: number;
  // Set while a rejection stands. The builder may ship it again whatever its status (never when banned), and that ship is not an
  // update, as in Pixl.
  rejectedAt?: Date | null;
};
// photos: how many live photos the entry holds. photoRule: true when the photo rule covers this entry (it was created after uploads
// shipped, see photoRuleApplies in journal-writer.ts). Both are only read when the context says uploads are on.
export type ShipJournal = {
  /** Hackatime time added at submit (tracked-time.ts): hours with no writing. */
  tracked?: boolean;
  hours: number;
  body: string;
  lapseUrl?: string | null;
  photos?: number;
  photoRule?: boolean;
  // Minutes a reviewer decided to keep for an already-reviewed entry. Only read when no entry says whether it was approved: a
  // cut on an entry not approved yet ends with the next ship, so that entry counts its claimed hours.
  keptMinutes?: number | null;
  // Approved in an earlier review, so its time is already in the project's approved total.
  approved?: boolean;
};
export type ShipContext = {
  // The plain refusal from eligibilityRefusal, or null when the builder is eligible. An omitted value fails closed: a caller
  // that forgets to pass the check must not silently mark the builder eligible.
  eligibilityRefusal?: string | null;
  // The "not school work, not paid Hack Club work" tick.
  attested?: boolean;
  // Whether the addresses answered, asked only at submit (link-check.ts). Absent on page previews.
  links?: { repo: { verdict: RepoVerdict } | null; demo: { verdict: LinkVerdict } | null };
  // README text once the source link check has fetched it. null or undefined: not available yet.
  readmeText?: string | null;
  changeNote?: string | null;
  // Minutes already approved on this project. Above 0, the ship needs new hours; undefined counts as 0.
  priorApprovedMinutes?: number;
  // True when the LOADOUT_UPLOADS flag is on. Off or undefined: the image check only waits and never blocks.
  uploadsOn?: boolean;
  // Whether the project has a live cover image. Only read when uploadsOn is true.
  hasCover?: boolean;
  // Synced seconds on the Hackatime projects the owner mapped to this project. null or undefined: no real data, so the check waits.
  hackatimeSeconds?: number | null;
  // Whether Hack Club Auth held a complete mailing address at the owner's last sign-in. null or undefined: not reported.
  hasMailingAddress?: boolean | null;
  // File paths from a complete repository tree. Missing or truncated source data leaves Hardware file checks waiting.
  repoFiles?: readonly string[] | null;
  // Recordings reported by a connected source, when that source answered.
  lapseRecordings?: number;
  // Enables the finished-build media check. No project field supplies it yet.
  finishedBuild?: boolean;
  // Internal override for deterministic gate tests; production callers use LOADOUT_LAPSE_HOSTS by leaving it unset.
  lapseHosts?: readonly string[];
};

export const SHIP_CODES = [
  "status_locked",
  "description_required",
  "track_required",
  "source_required",
  "source_invalid",
  "demo_required",
  "demo_invalid",
  "demo_is_repo",
  "design_demo_invalid",
  "build_demo_video_required",
  "repo_not_git",
  "repo_not_found",
  "demo_unreachable",
  "cover_required",
  "cover_waiting",
  "journal_too_short",
  "update_minimum",
  "images_waiting",
  "journal_images",
  "readme_missing",
  "readme_too_short",
  "readme_waiting",
  "eligibility_blocked",
  "address_required",
  "address_waiting",
  "attestation_required",
  "change_note_required",
  "hackatime_waiting",
  "hackatime_hours",
  "lapse_required",
  "bom_missing",
  "step_missing",
  "cad_source_missing",
  "readme_no_image",
  "build_media_missing",
] as const;
export type ShipCode = (typeof SHIP_CODES)[number];

// Only the dialog can clear these two (tick the box, write the note), so they must not disable the button that opens it.
export const BUILDER_CODES: readonly ShipCode[] = ["attestation_required", "change_note_required"];

export type ShipBlocker = { code: ShipCode; message: string };
export type ShipItemState = "pass" | "fail" | "waiting";
export type ShipItem = { code: ShipCode; label: string; state: ShipItemState; message: string };
export type ShipCheck = { ok: boolean; blockers: ShipBlocker[]; items: ShipItem[]; readme: ReadmeGate };

// The journal text rule lives in journal.ts (checked when an entry is saved). It is exported here too for older callers.
export { journalTextLength, journalTextNeeded };

// A note is needed when the ship follows a "needs changes", is an update of an approved project, or repeats an earlier resubmit.
export function needsChangeNote(project: Pick<ShipProject, "status" | "isUpdate" | "resubmitCount" | "rejectedAt">): boolean {
  return canonicalStatus(project.status) === "needs-changes" || (project.isUpdate && !project.rejectedAt) === true || (project.resubmitCount ?? 0) > 0;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// A rejected project can be shipped again from any status but banned (Pixl's ship route).
export function shipsAgain(project: Pick<ShipProject, "status" | "rejectedAt">): boolean {
  return Boolean(project.rejectedAt) && canonicalStatus(project.status) !== "banned";
}

export function checkShip(project: ShipProject, journals: readonly ShipJournal[], _now: Date, context: ShipContext = {}): ShipCheck {
  const items: ShipItem[] = [];
  const add = (code: ShipCode, label: string, state: ShipItemState, message: string) => items.push({ code, label, state, message });

  if (isLocked(project.status) && !shipsAgain(project)) {
    add("status_locked", "Project can be submitted", "fail", "This project can't be submitted right now. It is already with a reviewer, approved or banned.");
  }

  const description = (project.description ?? "").trim();
  add(
    "description_required",
    "Description written",
    description.length >= DESCRIPTION_MIN ? "pass" : "fail",
    `Write a description of at least ${DESCRIPTION_MIN} characters, so a reviewer knows what the project is before they open it.`,
  );

  add(
    "track_required",
    "Track picked",
    project.track && (TRACKS as readonly string[]).includes(project.track) ? "pass" : "fail",
    "Pick one of the four tracks: Tools, Systems, Compute or Hardware.",
  );

  const repoText = (project.repoUrl ?? "").trim();
  if (repoText === "") {
    add("source_required", "Source code address is a public https address", "fail", "Add the public https address of your source code.");
  } else {
    const repo = checkLinkUrl(repoText, "source link");
    add("source_invalid", "Source code address is a public https address", repo.ok ? "pass" : "fail", repo.ok ? "" : repo.message);
  }

  const demoText = (project.demoUrl ?? "").trim();
  if (demoText === "") {
    add("demo_required", "Demo address is a public https address", "fail", "Add the public https address of your demo.");
  } else {
    const demo = checkLinkUrl(demoText, "demo link");
    add("demo_invalid", "Demo address is a public https address", demo.ok ? "pass" : "fail", demo.ok ? "" : demo.message);
  }

  if (demoText !== "" && checkLinkUrl(demoText, "demo link").ok) {
    const rule = checkDemoRules({ demoUrl: demoText, isHardware: project.track === "Hardware", finishedBuild: context.finishedBuild });
    if (rule) add(rule.code, "Demo shows the project working", "fail", rule.message);
  }

  const repoLink = context.links?.repo?.verdict;
  if (repoLink === "not-git") {
    add("repo_not_git", "Source code address is a repository", "fail", "The source address has to be a git repository.");
  } else if (repoLink === "dead" || repoLink === "blocked") {
    add("repo_not_found", "Source code address opens", "fail", "The source address does not open. Check it is public and spelled correctly.");
  }
  const demoLink = context.links?.demo?.verdict;
  if (demoLink === "dead" || demoLink === "blocked") {
    add("demo_unreachable", "Demo address opens", "fail", "The demo address does not open. Check it is public and spelled correctly.");
  }

  // The cover can only be uploaded while uploads are on and the project is unlocked (a rejected project can ship again while
  // locked), so outside that the check waits.
  if (context.uploadsOn === true && context.hasCover === true) {
    add("cover_required", "Project image", "pass", "");
  } else if (context.uploadsOn === true && context.hasCover === false && journalOpen(canonicalStatus(project.status))) {
    add("cover_required", "Project image", "fail", "Upload a project image on the project page.");
  } else {
    add("cover_waiting", "Project image", "waiting", "A project image can't be added here right now. This does not block you.");
  }

  // Journals are optional, as in Pixl: no entry is needed to ship, and there is no entry-per-hours rule. The text rule is checked
  // when an entry is saved; it is repeated here only for entries written before that check existed.
  const short = journals.filter((entry) => !entry.tracked && journalTextLength(entry.body) < journalTextNeeded(entry.hours));
  if (short.length > 0) {
    add(
      "journal_too_short",
      "Journal entries are long enough",
      "fail",
      `${plural(short.length, "journal entry is", "journal entries are")} too short. An entry that logs time needs 100 characters of text for every hour, and at least 100. Images don't count as text.`,
    );
  }

  // Hours approved before mean a verdict needs new ones (review-rules), however the project came back: also after a
  // rejection and a new ship, when it no longer counts as an update. Ask for them here, not at review.
  if ((project.isUpdate && !project.rejectedAt) === true || (context.priorApprovedMinutes ?? 0) > 0) {
    // New work is what the entries written since the last approval log. Entries approved before are already in the approved total,
    // whatever the reviewer credited for them (the ship total can be lower than the entries, as in Pixl), so they never count again.
    // An older caller that does not say which entries were approved falls back to comparing kept minutes with the prior total.
    const knowsApproved = journals.some((entry) => entry.approved !== undefined);
    // Shipping again clears the last review's cuts (journal-decisions.ts), so entries not approved yet count in full.
    const minutesOf = (entry: ShipJournal): number => {
      if (!knowsApproved && Number.isFinite(entry.keptMinutes)) return Math.max(0, entry.keptMinutes as number);
      return Number.isFinite(entry.hours) ? Math.max(0, entry.hours) * 60 : 0;
    };
    const rule = knowsApproved
      ? updateMinimumMet({ priorApprovedMinutes: 0, totalMinutes: Math.round(journals.filter((entry) => !entry.approved).reduce((sum, entry) => sum + minutesOf(entry), 0)) })
      : updateMinimumMet({ priorApprovedMinutes: context.priorApprovedMinutes ?? 0, totalMinutes: Math.round(journals.reduce((sum, entry) => sum + minutesOf(entry), 0)) });
    add(
      "update_minimum",
      `At least ${UPDATE_MIN_HOURS} new hours`,
      rule.met ? "pass" : "fail",
      `An update needs at least ${UPDATE_MIN_HOURS} new hours of work since the last approval. You have ${formatHours(rule.newMinutes / 60)} so far. You need ${formatHours(rule.missingMinutes / 60)} more, tracked in Hackatime or written up in your journal.`,
    );
  }

  if (context.uploadsOn === true) {
    // One photo per 4 hours an entry logs, at least one, counted to 12 hours. Only entries created after uploads shipped.
    const lacking = journals.filter((entry) => entry.photoRule === true && (entry.photos ?? 0) < photosNeeded(entry.hours));
    add(
      "journal_images",
      "Journal entries have photos",
      lacking.length === 0 ? "pass" : "fail",
      `${plural(lacking.length, "journal entry needs", "journal entries need")} more photos. Add one photo for every 4 hours an entry logs, and at least one.`,
    );
  } else {
    add("images_waiting", "Journal images", "waiting", "Waiting for uploads. Image checks for journal entries start once uploads are connected. This does not block you yet.");
  }

  const readme = checkReadme(context.readmeText);
  if (readme.status === "waiting") {
    add("readme_waiting", "README has 100 words", "waiting", "The README can't be read from this source address yet. It does not block you.");
  } else if (readme.status === "missing") {
    add("readme_missing", "README has 100 words", "fail", "We found no README to read. Only GitHub repositories are read, so link a public one with a README that explains the project in at least 100 words.");
  } else {
    add(
      "readme_too_short",
      "README has 100 words",
      readme.status === "passed" ? "pass" : "fail",
      `Your README has ${plural(readme.words, "word", "words")} of text. Add more so it reaches ${MIN_README_WORDS} words. Badges, links and code don't count.`,
    );
  }

  const refusal = context.eligibilityRefusal === undefined ? "Eligibility could not be confirmed." : context.eligibilityRefusal;
  add("eligibility_blocked", "Account is eligible", refusal === null ? "pass" : "fail", refusal ?? "");

  if (context.hasMailingAddress === true) {
    add("address_required", "Mailing address on Hack Club Auth", "pass", "");
  } else if (context.hasMailingAddress === false) {
    add("address_required", "Mailing address on Hack Club Auth", "fail", "Add your mailing address to your Hack Club Auth account, then sign out of LOADOUT and sign in again.");
  } else {
    add("address_waiting", "Mailing address on Hack Club Auth", "waiting", "LOADOUT can't check for a mailing address yet. This does not block you.");
  }

  add(
    "attestation_required",
    "Not school work and not paid Hack Club work",
    context.attested === true ? "pass" : "fail",
    "Confirm this is not school work and not paid Hack Club work.",
  );

  if (needsChangeNote(project)) {
    const note = checkChangeNote(context.changeNote);
    add("change_note_required", "Change note written", note.ok ? "pass" : "fail", note.ok ? "" : note.message);
  }

  if (project.track === "Hardware") {
    const hosts = context.lapseHosts ?? LAPSE_HOSTS;
    const hasJournalLapse = journals.some((entry) => entry.lapseUrl !== null && entry.lapseUrl !== undefined && validateLapseUrl(entry.lapseUrl, hosts).ok);
    const knownLapseCount = typeof context.lapseRecordings === "number" && Number.isFinite(context.lapseRecordings) && context.lapseRecordings >= 0;
    const hasFetchedLapse = typeof context.lapseRecordings === "number" && Number.isFinite(context.lapseRecordings) && context.lapseRecordings > 0;
    const lapseState = hasJournalLapse || hasFetchedLapse ? "pass" : knownLapseCount ? "fail" : "waiting";
    const lapseMessage = lapseState === "pass"
      ? "Lapse recordings are available to reviewers."
      : lapseState === "fail"
        ? "No Lapse recording is available for this project."
        : "Lapse recording availability is not known yet. This does not block you.";
    add("lapse_required", "Lapse recording availability", lapseState, lapseMessage);

    const checks = checkHardwareFiles(context.repoFiles, context.readmeText);
    const fileMessage = (state: ShipItemState, present: string, missing: string) => state === "pass"
      ? present
      : state === "fail"
        ? missing
        : "The source files could not be checked yet. This does not block you.";
    add("bom_missing", "Bill of materials CSV", checks.bomMissing, fileMessage(checks.bomMissing, "A .csv file is in the source repository.", "Add a .csv bill of materials to the source repository."));
    add("step_missing", "STEP model export", checks.stepMissing, fileMessage(checks.stepMissing, "A .step or .stp file is in the source repository.", "Add a .step or .stp model export to the source repository."));
    add("cad_source_missing", "CAD source file or Onshape link", checks.cadSourceMissing, fileMessage(checks.cadSourceMissing, "A CAD source file or Onshape link is available.", "Add a CAD source file or an Onshape link in the README."));
    add(
      "readme_no_image",
      "README includes a project image",
      checks.readmeNoImage,
      checks.readmeNoImage === "pass"
        ? "The README includes a project image."
        : checks.readmeNoImage === "fail"
          ? "Add a project image to the README. Status badges do not count."
          : "The README could not be checked yet. This does not block you.",
    );

    const buildMedia = checkBuildMedia(context.finishedBuild, context.readmeText, journals);
    add(
      "build_media_missing",
      "Finished build media",
      buildMedia,
      buildMedia === "pass"
        ? "Photo or video evidence is available in the README or a journal entry."
        : buildMedia === "fail"
          ? "Add a photo or video of the finished build to the README or a journal entry."
          : "This check is waiting for reliable finished-build and media status. It does not block you.",
    );
  } else {
    const seconds = context.hackatimeSeconds;
    if (typeof seconds === "number" && Number.isFinite(seconds)) {
      add(
        "hackatime_hours",
        "At least 1 hour in Hackatime",
        seconds >= HACKATIME_MIN_SECONDS ? "pass" : "fail",
        seconds >= HACKATIME_MIN_SECONDS ? "" : "Track at least 1 hour in the Hackatime project linked to this one. New time counts after Hackatime syncs.",
      );
    } else {
      add("hackatime_waiting", "Hackatime hours", "waiting", "Waiting for Hackatime. It does not block you yet.");
    }
  }

  const blockers = items.filter((item) => item.state === "fail").map(({ code, message }) => ({ code, message }));
  return { ok: blockers.length === 0, blockers, items, readme };
}

// The first blocker that keeps the page's submit button off. The attestation and the change note are filled in inside the dialog,
// so they don't count here; the dialog's confirm button handles them and the server checks everything again.
export function firstTriggerBlocker(result: Pick<ShipCheck, "blockers">): ShipBlocker | null {
  return result.blockers.find((blocker) => !BUILDER_CODES.includes(blocker.code)) ?? null;
}
