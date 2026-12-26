import type { DipCheck } from "@/reviewer-dash/lib/doubleDipCheck";
import { isSafeUrl } from "@/reviewer-dash/lib/safeUrl";
import { Badge, Callout, formatDate, formatDateTime, Muted, TextLink } from "@/reviewer-dash/app/_ui/ui";

// The Other YSWS tab for a real ship: what the saved double-dip check compared, what it found, and the links to check by hand.
export function DipCheckPanel({ check, repoUrl, demoUrl }: { check: DipCheck | null; repoUrl: string | null; demoUrl: string | null }) {
  const links = [
    { label: "Repo", url: repoUrl },
    { label: "Demo", url: demoUrl },
  ].filter((link): link is { label: string; url: string } => Boolean(link.url) && isSafeUrl(link.url!));
  const partial = !check || check.skipped.length > 0 || check.status === "error";
  return (
    <div className="flex flex-col gap-3 p-4">
      {!check ? (
        <Callout tone="warning" icon="important">
          No double-dip check is saved for this ship. Do not treat this as a clean result.
        </Callout>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {check.matches.length > 0 ? (
              <Badge tone="danger">
                {check.matches.length} {check.matches.length === 1 ? "match" : "matches"}
              </Badge>
            ) : check.status === "error" ? (
              <Badge tone="warning">Could not run</Badge>
            ) : (
              <Badge tone={partial ? "neutral" : "success"}>No match found</Badge>
            )}
            <Muted className="text-xs">
              Checked {formatDateTime(check.checkedAt)}
              {check.earlier ? " · for an earlier submission" : ""}
            </Muted>
          </div>
          {check.summary && <p className="break-words text-sm">{check.summary}</p>}
          {check.skipped.length > 0 && (
            <Callout tone="warning" icon="important">
              Not compared: {check.skipped.join("; ")}. A project from another program would not show up here.
            </Callout>
          )}
          {check.matches.length > 0 && (
            <ul>
              {check.matches.map((match, index) => (
                <li key={index} className="flex flex-col gap-1 hc-list-row py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{match.program}</span>
                    <Badge>{match.hours}h</Badge>
                    <Muted className="ml-auto text-xs">{match.approvedAt ? `approved ${formatDate(match.approvedAt)}` : "no date"}</Muted>
                  </div>
                  {match.title && <p className="break-words text-sm">{match.title}</p>}
                  {isSafeUrl(match.url) && (
                    <TextLink href={match.url} external className="break-all text-sm">
                      {match.url}
                    </TextLink>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {links.length > 0 && (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <Muted>Check by hand:</Muted>
          {links.map((link) => (
            <TextLink key={link.label} href={link.url} external>
              {link.label}
            </TextLink>
          ))}
        </p>
      )}
    </div>
  );
}
