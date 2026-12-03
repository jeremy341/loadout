import { depthLabel, type LeaderboardRange, type LeaderRow } from "@/lib/platform/community";

// A ranked list of handles by approved hours. Equal hours share a rank and are marked "tied" in words. No Ore is shown for
// anyone, and depth is one metre for each approved hour.
export function LeaderTable({ rows, range, caption }: { rows: LeaderRow[]; range: LeaderboardRange; caption: string }) {
  return (
    // At very large text on a small phone the sheet scrolls sideways, so it is a named region the keyboard can reach.
    <div className="cm-leader pf-paper" role="region" aria-label={caption} tabIndex={0}>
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
            <tr key={row.handle}>
              <td className="cm-rank">
                {row.rank}
                {row.tied ? <span className="cm-tie"> tied</span> : null}
              </td>
              <th scope="row" className="cm-handle">
                {row.handle}
              </th>
              <td className="cm-num">{row.hours} H</td>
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
