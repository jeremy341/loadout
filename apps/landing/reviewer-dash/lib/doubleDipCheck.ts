import { shipChecksForSeq, type CheckRow } from "@/lib/platform/fraud/checks";

// The double-dip check saved when a ship was submitted (lib/platform/fraud/double-dip-data.ts), shaped for the desk. Nothing is
// compared here.
export type DipMatch = { url: string; program: string; hours: number; builderHours: number; approvedAt: string | null; title: string | null };
export type DipCheck = {
  status: string;
  summary: string;
  checkedAt: string;
  /** Saved for an earlier submission of this project, not the one under review. */
  earlier: boolean;
  matches: DipMatch[];
  skipped: string[];
  systemNote: string;
};

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function toDipCheck(row: CheckRow, earlier: boolean): DipCheck {
  const detail = record(row.detail);
  return {
    status: row.status,
    summary: row.summary ?? "",
    checkedAt: row.checkedAt.toISOString(),
    earlier,
    matches: (Array.isArray(detail.matches) ? detail.matches : []).map((item) => {
      const match = record(item);
      return {
        url: text(match.url),
        program: text(match.program) || "Unknown program",
        hours: Number(match.hours) || 0,
        builderHours: Number(match.builderHours) || 0,
        // Stored as Unix seconds.
        approvedAt: typeof match.approvedAt === "number" && match.approvedAt > 0 ? new Date(match.approvedAt * 1000).toISOString() : null,
        title: text(match.title) || null,
      };
    }),
    skipped: (Array.isArray(detail.skipped) ? detail.skipped : []).filter((item): item is string => typeof item === "string"),
    systemNote: text(detail.systemNote),
  };
}

export async function doubleDipCheck(seq: number): Promise<DipCheck | null> {
  const { current, earlier } = await shipChecksForSeq(seq);
  const now = current.find((row) => row.kind === "double-dip");
  const before = now ? undefined : earlier.find((row) => row.kind === "double-dip");
  const row = now ?? before;
  return row ? toDipCheck(row, !now) : null;
}
