import Link from "next/link";
import type { CSSProperties } from "react";
import { depthLabel, type LeaderboardRange, type LeaderRow } from "@/lib/platform/community";

// The board as one ordered list, by approved hours. The first three are torn sheets that step down like a podium, the rest are
// ruled rows with the hours drawn as blocks (a share of the most on the board, hidden from assistive technology). Equal hours
// share a rank and are marked "tied" in words. No Ore is shown for anyone, and depth is one metre for each approved hour. A
// handle opens that builder's page (your own goes on to your profile). The viewer's entry says "you" and how far the next rank is.
export function LeaderList({ rows, range, label, you = null }: { rows: LeaderRow[]; range: LeaderboardRange; label: string; you?: string | null }) {
  const most = Math.max(1, ...rows.map((row) => row.hours));
  return (
    <ol className="cm-leader" aria-label={label}>
      {rows.map((row, index) => {
        const mine = row.handle === you;
        // The closest builder above with more hours than you.
        const ahead = mine ? rows.slice(0, index).findLast((other) => other.hours > row.hours) : undefined;
        const [metres, deeper] = depthLabel(range, row.hours).split(" deeper");
        const top = index < 3;
        return (
          <li key={row.handle} className={top ? "cm-entry cm-top pf-paper" : "cm-entry cm-row"} data-rank={row.rank} data-you={mine ? "true" : undefined}>
            <span className="cm-rank">
              <span className={top ? undefined : "pf-sr"}>Rank </span>
              {row.rank}
              {row.tied ? <span className="cm-tie"> tied</span> : null}
            </span>
            <span className="cm-face" aria-hidden="true">{row.handle.slice(0, 1).toUpperCase()}</span>
            <span className="cm-who">
              <Link className="cm-handle" href={`/dashboard/builders/${row.handle}`}>{row.handle}</Link>
              {mine ? <span className="cm-you">you</span> : null}
              {ahead ? <span className="cm-gap">{Math.round((ahead.hours - row.hours) * 10) / 10} H behind {ahead.handle}</span> : null}
            </span>
            {top ? null : <span className="cm-blocks" aria-hidden="true" style={{ "--cm-share": `${(row.hours / most) * 100}%` } as CSSProperties} />}
            <span className="cm-hours">{row.hours} H <span className={top ? undefined : "pf-sr"}>approved</span></span>
            <span className="cm-depth">
              {metres}
              {deeper === undefined ? null : <span className="cm-deeper"> deeper</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
