import { recordAudit } from "@/lib/platform/audit";
import { db } from "@/lib/platform/db";
import { readViewer } from "@/lib/platform/session";
import { reviewApi } from "@/reviewer-dash/lib/apiGuard";
import { listProjects } from "@/reviewer-dash/lib/db";

export const dynamic = "force-dynamic";

// A CSV of the approved projects (Pixl's export of the YSWS fields): the real ships, and in sample mode the invented ones too.
// Owners only, review host only. No names, emails or addresses.
const cell = (value: unknown): string => {
  let text = String(value ?? "");
  // A cell that starts like a formula is quoted as text, so a spreadsheet does not run it.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

export const GET = reviewApi("api.projects.export", "owner", async () => {
  const [viewer, projects] = await Promise.all([readViewer(), listProjects(undefined, { includeArchived: false, limit: Number.POSITIVE_INFINITY })]);
  const rows = projects.filter((p) => p.status === "approved" && !p.banned_at && !p.rejected_at);
  const header = ["Project number", "Name", "Code URL", "Playable URL", "Description", "Hours"];
  const lines = [header.map(cell).join(",")];
  for (const p of rows.sort((a, b) => a.id - b.id))
    lines.push([p.id, p.name, p.repo_url, p.demo_url, p.description, p.approved_hours].map(cell).join(","));
  // The owner who pulled the CSV is recorded; the file itself has no personal fields.
  await recordAudit(db(), {
    actorId: viewer?.id ?? "anonymous",
    action: "api.projects.export",
    targetType: "Project",
    targetId: "approved-projects",
    reason: "Owner downloaded the approved projects CSV.",
    after: { rowCount: rows.length },
  });
  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="approved-projects.csv"',
      "Cache-Control": "no-store",
    },
  });
});
