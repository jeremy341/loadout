/* eslint-disable @next/next/no-img-element */
import { Badge, EmptyState, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { formatSeconds, type LapseEvidence } from "@/reviewer-dash/lib/hackatimeEvidence";
import { isSafeUrl } from "@/reviewer-dash/lib/safeUrl";

function safeHttpsUrl(value: string | null): value is string {
  if (!value || !isSafeUrl(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

function AutomaticLapse({ lapse }: { lapse: Extract<LapseEvidence, { source: "hackatime" }> }) {
  const playbackUrl = safeHttpsUrl(lapse.playbackUrl) ? lapse.playbackUrl : null;
  const thumbnailUrl = safeHttpsUrl(lapse.thumbnailUrl) ? lapse.thumbnailUrl : null;
  return (
    <>
      <Badge tone="success">Hackatime recording</Badge>
      <p className="text-sm font-bold">{lapse.name}</p>
      {lapse.duration > 0 ? <p className="hc-caption text-xs">{formatSeconds(lapse.duration)}</p> : null}
      {playbackUrl ? (
        <video
          aria-label={`Playback for ${lapse.name}`}
          src={playbackUrl}
          poster={thumbnailUrl ?? undefined}
          controls
          preload="none"
          className="mt-2 max-h-96 max-w-full bg-black"
        />
      ) : thumbnailUrl ? (
        <img src={thumbnailUrl} alt={`Thumbnail for ${lapse.name}`} referrerPolicy="no-referrer" className="mt-2 max-h-96 max-w-full object-contain" />
      ) : null}
    </>
  );
}

function JournalLapse({ lapse }: { lapse: Extract<LapseEvidence, { source: "journal" }> }) {
  return (
    <>
      <Badge outline>Journal fallback link</Badge>
      <p className="text-sm font-bold">{lapse.title || "Journal entry"}</p>
      <p className="hc-caption text-xs">{formatDateTime(lapse.createdAt)}</p>
      {isSafeUrl(lapse.url) ? (
        <a href={lapse.url} target="_blank" rel="noopener noreferrer" className="hc-link break-all text-sm">
          {lapse.url}
        </a>
      ) : (
        <p className="break-all text-sm">{lapse.url}</p>
      )}
    </>
  );
}

export function LapsePanel({ lapses }: { lapses: LapseEvidence[] }) {
  if (lapses.length === 0) return <EmptyState title="No Lapse recordings" icon="external" />;

  return (
    <ul>
      {lapses.map((lapse) => (
        <li key={lapse.id} className="hc-list-row flex flex-col items-start gap-1 p-4">
          {lapse.source === "hackatime" ? <AutomaticLapse lapse={lapse} /> : <JournalLapse lapse={lapse} />}
        </li>
      ))}
    </ul>
  );
}
