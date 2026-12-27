import Link from "next/link";
import { SegmentedControl } from "@/components/ui/Tabs";
import { LEADERBOARD_RANGE_LABELS, LEADERBOARD_RANGES, leaderboardHref, type LeaderboardRange, type LeaderRow } from "@/lib/platform/community";

// Builders ranked by Hackatime hours, this week or all time, from the same nightly snapshot the public stats endpoint serves. Only
// builders who turned stats on appear. Equal hours share a rank and are marked "tied" in words. No Ore is shown for anyone.
export function Leaderboard({ rows, range, asOf }: Readonly<{ rows: readonly LeaderRow[]; range: LeaderboardRange; asOf: string | null }>) {
  const caption = `${LEADERBOARD_RANGE_LABELS[range]}, by Hackatime hours`;
  return (
    <>
      <SegmentedControl
        label="Choose a range"
        value={range}
        items={LEADERBOARD_RANGES.map((value) => ({ key: value, label: LEADERBOARD_RANGE_LABELS[value], href: leaderboardHref(value) }))}
      />
      {rows.length === 0 ? (
        <p className="cm-empty">
          No builder is on this board yet. To show your hours, turn on public stats in <Link href="/dashboard/settings">Settings</Link>.
        </p>
      ) : (
        <>
          {/* Long boards scroll inside this box, so it is a named region the keyboard can reach. */}
          <div className="cm-leader" role="region" aria-label={caption} tabIndex={0}>
            <table className="pf-z-table">
              <caption className="pf-sr">{caption}</caption>
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Builder</th>
                  <th scope="col">Hours</th>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="cm-note">
            As of {asOf ? `the snapshot for ${asOf}` : "the first snapshot"}. Only builders who turned stats on in Settings appear.
          </p>
        </>
      )}
    </>
  );
}
