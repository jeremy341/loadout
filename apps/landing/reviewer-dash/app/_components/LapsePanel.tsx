import { EmptyState, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import type { LapseEvidence } from "@/reviewer-dash/lib/hackatimeEvidence";
import { isSafeUrl } from "@/reviewer-dash/lib/safeUrl";

export function LapsePanel({ lapses }: { lapses: LapseEvidence[] }) {
  if (lapses.length === 0) return <EmptyState title="No Lapse links" icon="external" />;

  return (
    <ul className="divide-y divide-[var(--border)]">
      {lapses.map((lapse) => (
        <li key={lapse.id} className="flex flex-col gap-1 p-4">
          <p className="text-sm font-bold">{lapse.title || "Journal entry"}</p>
          <p className="hc-caption text-xs">{formatDateTime(lapse.createdAt)}</p>
          {isSafeUrl(lapse.url) ? (
            <a href={lapse.url} target="_blank" rel="noopener noreferrer" className="hc-link break-all text-sm">
              {lapse.url}
            </a>
          ) : (
            <p className="break-all text-sm">{lapse.url}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
