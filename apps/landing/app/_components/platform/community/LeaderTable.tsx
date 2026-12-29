import Link from "next/link";
import type { CSSProperties } from "react";
import { depthLabel, type LeaderboardRange, type LeaderRow } from "@/lib/platform/community";

// A ranked list of handles by approved hours. Equal hours share a rank and are marked "tied" in words. No Ore is shown for
// anyone, and depth is one metre for each approved hour. On a wide screen a bar beside the hours shows them as a share of the most
// hours on the board; it repeats the figure, so it is hidden from assistive technology. A handle opens that builder's page (your own
// goes on to your profile), and the viewer's row says "you".
export function LeaderTable({ rows, range, caption, you = null }: { rows: LeaderRow[]; range: LeaderboardRange; caption: string; you?: string | null }) {
  const most = Math.max(1, ...rows.map((row) => row.hours));
  return (
    // At very large text on a small phone the table scrolls sideways, so it is a named region the keyboard can reach.
    <div className="cm-leader pf-plate" role="region" aria-label={caption} tabIndex={0}>
      <table className="pf-z-table">
        <caption className="pf-sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Builder</th>
            <th scope="col">Approved hours</th>
            <th scope="col">{range === "week" ? "Depth gained" : "Depth"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.handle} data-you={row.handle === you ? "true" : undefined}>
              <td className="cm-rank">
                {row.rank}
                {row.tied ? <span className="cm-tie"> tied</span> : null}
              </td>
              <th scope="row" className="cm-handle">
                <Link href={`/dashboard/builders/${row.handle}`}>{row.handle}</Link>
                {row.handle === you ? <span className="cm-you"> you</span> : null}
              </th>
              <td className="cm-num cm-hours">
                <span className="cm-hours-bar" aria-hidden="true" style={{ "--cm-share": `${(row.hours / most) * 100}%` } as CSSProperties} />
                <span>{row.hours} H</span>
              </td>
              <td className="cm-num">
                {depthLabel(range, row.hours).replace(/ deeper$/, "")}
                {range === "week" ? <span className="cm-deeper"> deeper</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
