// The YSWS project submission record for one person on one approved project. Pure: no database, no settings, no network.
// lib/platform/airtable-submit.ts reads the data and sends it.
//
// PROVISIONAL: the base, the table and the column names are not confirmed. The names below follow the columns other Hack Club YSWS
// programmes use for project submissions; check every one against the real table before
// LOADOUT_AIRTABLE_SYNC is turned on.
//
// The record holds personal data. Do not log it. "Automation - *" columns are never set: forwarding a record to the Unified
// Database is an organiser's step inside Airtable.
import { parseAuditNote } from "@/reviewer-dash/lib/auditNote";

export type AirtableField =
  | "Code URL"
  | "Playable URL"
  | "Description"
  | "GitHub Username"
  | "Email"
  | "First Name"
  | "Last Name"
  | "Birthday"
  | "Address (Line 1)"
  | "Address (Line 2)"
  | "City"
  | "State / Province"
  | "Country"
  | "ZIP / Postal Code"
  | "Screenshot"
  | "Optional - Override Hours Spent"
  | "Optional - Override Duplicate Justification"
  | "Optional - Override Age Justification"
  | "Justification - Specific Technical Features"
  | "Justification - Deflation Justification"
  | "Justification - Additional Justification"
  | "Justification - Hackatime Project Name(s) + Date Range(s)"
  | "Justification - Submitter Hackatime ID"
  | "Justification - Lapse Links, comma-separated"
  | "Justification - Alternate Tracking Method";

export type SubmissionSource = {
  project: {
    status: string;
    bannedAt: Date | null;
    rejectedAt: Date | null;
    heldAt: Date | null;
    repoUrl: string | null;
    demoUrl: string | null;
    description: string | null;
  };
  submitter: { email: string; bannedAt: Date | null; hackatimeUserId?: string | null };
  /** This person's minutes newly approved by this approval. Minutes an earlier submission already counted are left out. */
  newApprovedMinutes: number;
  /** Handles (builder-label.ts, never display names) of everyone who gets a record for this project, the submitter included. */
  teamNames: readonly string[];
  /** The audit note stored on the approving verdict. */
  auditNote: string;
  /** From the sealed columns, opened by the caller. Missing parts are left out. */
  legalName?: { first: string; last: string } | null;
  /** "YYYY-MM-DD". */
  birthday?: string | null;
  address?: { line1: string; line2: string | null; city: string; region: string | null; postcode: string | null; country: string } | null;
  /** "name M/D/YYYY-M/D/YYYY, ..." for this person's Hackatime projects on this ship. */
  hackatimeRanges?: string;
  /** The stored double-dip note, when the check found an earlier submission. */
  duplicateNote?: string;
  lapseUrls?: readonly string[];
  /** The absolute public journal link, when the project has one. */
  journalUrl?: string | null;
};

export type SubmissionRecord =
  | { ok: false; reason: "not_approved" | "banned" | "held" }
  | {
      ok: true;
      provisional: true;
      fields: Partial<Record<AirtableField, string | number>>;
      /** Columns LOADOUT cannot fill for this record, and why. */
      unfilled: readonly { field: AirtableField; why: string }[];
    };

// Columns LOADOUT has no data for on any project.
const NEVER_FILLED: readonly { fields: readonly AirtableField[]; why: string }[] = [
  { fields: ["Screenshot"], why: "Project covers need a signed-in viewer, so there is no public image address." },
];

function githubOwner(repoUrl: string): string {
  try {
    const url = new URL(repoUrl);
    if (url.hostname !== "github.com" && url.hostname !== "www.github.com") return "";
    return url.pathname.split("/").filter(Boolean)[0] ?? "";
  } catch {
    return "";
  }
}

function duplicateNotes(teamNames: readonly string[], stored: string): string {
  const names = [...new Set(teamNames.map((name) => name.trim()).filter(Boolean))];
  const team = names.length > 1 ? `Team project with one record per person, each with their own hours. Team: ${names.join(", ")}.` : "";
  return [team, stored.trim()].filter(Boolean).join(" ");
}

export function submissionRecord(source: SubmissionSource): SubmissionRecord {
  const { project, submitter } = source;
  if (project.status !== "approved" || project.rejectedAt) return { ok: false, reason: "not_approved" };
  if (project.bannedAt || submitter.bannedAt) return { ok: false, reason: "banned" };
  if (project.heldAt) return { ok: false, reason: "held" };

  const fields: Partial<Record<AirtableField, string | number>> = {};
  const unfilled: { field: AirtableField; why: string }[] = NEVER_FILLED.flatMap(({ fields: names, why }) => names.map((field) => ({ field, why })));
  const put = (field: AirtableField, value: string | null | undefined, why?: string) => {
    const text = (value ?? "").trim();
    if (text) fields[field] = text;
    else if (why) unfilled.push({ field, why });
  };

  put("Code URL", project.repoUrl, "The project has no code link.");
  put("Playable URL", project.demoUrl, "The project has no demo link.");
  put("Description", project.description, "The project has no description.");
  put("GitHub Username", githubOwner(project.repoUrl ?? ""), "The code link is not a github.com repository.");
  // An account that Hack Club Auth gave no email for carries a stand-in address that can never receive mail (hca.ts).
  put("Email", submitter.email.endsWith("@users.invalid") ? "" : submitter.email, "Hack Club Auth returned no email for this account.");
  put("First Name", source.legalName?.first, "No legal first name from Hack Club Auth is stored.");
  put("Last Name", source.legalName?.last, "No legal last name from Hack Club Auth is stored.");
  put("Birthday", source.birthday, "No birth date is stored.");
  const address = source.address;
  put("Address (Line 1)", address?.line1, "No address is stored.");
  put("Address (Line 2)", address?.line2);
  put("City", address?.city, "No address is stored.");
  put("State / Province", address?.region);
  put("Country", address?.country, "No address is stored.");
  put("ZIP / Postal Code", address?.postcode, "No postal code is stored.");
  put("Justification - Hackatime Project Name(s) + Date Range(s)", source.hackatimeRanges);
  fields["Optional - Override Hours Spent"] = Math.round(Math.max(0, source.newApprovedMinutes) / 6) / 10;

  const notes = parseAuditNote(source.auditNote);
  put("Justification - Specific Technical Features", notes["TECHNICAL FEATURES"], "The audit note has no technical features section.");
  put("Justification - Additional Justification", notes.NOTES, "The audit note has no notes section.");
  // These two are written only when a reviewer had to give them.
  put("Justification - Deflation Justification", notes["DEFLATION REASON"]);
  put("Optional - Override Age Justification", notes["AGE JUSTIFICATION"]);

  put("Optional - Override Duplicate Justification", duplicateNotes(source.teamNames, source.duplicateNote ?? ""));
  put("Justification - Submitter Hackatime ID", submitter.hackatimeUserId);
  put("Justification - Lapse Links, comma-separated", [...new Set((source.lapseUrls ?? []).map((url) => url.trim()).filter(Boolean))].join(", "));
  put("Justification - Alternate Tracking Method", source.journalUrl);

  return { ok: true, provisional: true, fields, unfilled };
}
