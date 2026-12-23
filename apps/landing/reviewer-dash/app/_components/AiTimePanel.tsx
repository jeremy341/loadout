"use client";

import type { CommitResult } from "@/reviewer-dash/lib/commits";
import { Badge, Callout, EmptyState, Mono, Muted } from "@/reviewer-dash/app/_ui/ui";

// Why the commit list is missing, in words. An unread repository is never a clean result.
const UNREAD: Record<string, string> = {
  unsupported: "the repository link is not on a host the desk reads",
  not_found: "the repository was not found, or is private",
  rate_limited: "the git host's rate limit was hit",
  forbidden: "the git host refused the request",
};

// Cross-references what the builder declared with which commits an AI tool signed: two independent, imperfect signals that corroborate
// (or contradict) each other. Fraudy's estimate from tracked time is in the automated checks panel (FraudChecksPanel).
export function AiTimePanel({
  result,
  usedAi,
  aiNotes,
  noDeclaration = false,
}: {
  result: CommitResult;
  usedAi: boolean;
  aiNotes: string | null;
  /** The ship carries no answer at all, which is not the same as declaring no AI use. */
  noDeclaration?: boolean;
}) {
  const { commits, error, hasMore } = result;
  const aiCommits = commits.filter((c) => c.ai);
  const mismatch = aiCommits.length > 0 && !usedAi;
  // Set when the check could not look at anything, so there is no count and no tick.
  const notRun = error
    ? `The commits could not be read: ${UNREAD[error] ?? "the git host did not answer"}.`
    : commits.length === 0
      ? "The repository has no commits to read."
      : null;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <p className="hc-eyebrow mb-1">Builder&apos;s AI declaration</p>
        {usedAi ? (
          <p className="whitespace-pre-wrap break-words text-sm">
            {aiNotes || "Ticked “AI used” but gave no details (pre-dates the details field)."}
          </p>
        ) : (
          <p className="hc-caption text-sm">
            {noDeclaration ? "No AI declaration was supplied with this ship." : "The builder did not declare AI use."}
          </p>
        )}
      </div>

      {mismatch && (
        <Callout tone="danger" icon="important">
          {aiCommits.length} commit{aiCommits.length === 1 ? "" : "s"} in this repo{" "}
          {aiCommits.length === 1 ? "is" : "are"} signed by an AI tool, but the builder did not tick &ldquo;AI
          used&rdquo;.
        </Callout>
      )}

      <div>
        <p className="hc-eyebrow mb-2">Commits signed by an AI tool{notRun ? "" : ` (${aiCommits.length})`}</p>
        {hasMore && !notRun && (
          <p className="hc-caption mb-2 text-sm">
            Partly checked: only the newest {commits.length} commits were read. Load more on the Commits tab.
          </p>
        )}
        {notRun ? (
          <EmptyState title="Not run" icon="important">
            {notRun} Open the repository to check by hand.
          </EmptyState>
        ) : aiCommits.length === 0 ? (
          <EmptyState title={hasMore ? "None in the commits read" : "No AI-signed commits"} icon={hasMore ? "important" : "checkmark"}>
            No sign in commit messages or authorship of an AI tool committing directly. This only catches tools
            that announce themselves, so absence proves nothing.
          </EmptyState>
        ) : (
          <ul>
            {aiCommits.map((c) => (
              <li key={c.sha} className="flex flex-col gap-1 hc-list-row py-2 [--row-inset:0px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Mono>{c.sha.slice(0, 7)}</Mono>
                  <Badge tone="warning" icon="important">
                    AI signed
                  </Badge>
                  <Muted className="ml-auto text-xs">{c.author}</Muted>
                </div>
                <p className="whitespace-pre-wrap break-words text-sm">{c.message}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
