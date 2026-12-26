"use client";

import { useSyncExternalStore } from "react";
import { allocateOre } from "@/lib/platform/team-credit";
import { creditFor } from "@/lib/platform/review-rules";
import { readTeamCredit, watchTeamCredit } from "@/reviewer-dash/lib/teamCredit";
import { Badge, Mono } from "@/reviewer-dash/app/_ui/ui";

export interface TeamSummaryRow {
  personId: string;
  name: string;
  /** Journal hours on this ship, and on earlier approved ones. */
  claimed: number;
  earlier: number;
  /** Hackatime time, as words. */
  tracked: string;
  /** The time check's AI share. Undefined hides the column. */
  ai?: string;
  age: number | null;
  ageWarning: boolean;
  /** What the entries keep now, shown until the form says otherwise. */
  hours: number;
}

/** One row per person: what they claimed, what was tracked, and the Ore approving would pay them. Hours to credit are in the sidebar. */
export function TeamSummary({ projectId, ownerId, rows, onPick }: { projectId: number; ownerId: string; rows: TeamSummaryRow[]; onPick: (personId: string) => void }) {
  const typed = useSyncExternalStore(watchTeamCredit, () => readTeamCredit(projectId), () => undefined);
  const hoursOf = (row: TeamSummaryRow) => typed?.[row.personId]?.hours ?? row.hours;
  const minutes = rows.map((row) => ({ personId: row.personId, minutes: Math.round(hoursOf(row) * 60) }));
  const ore = allocateOre(creditFor({ approvedMinutes: minutes.reduce((sum, share) => sum + share.minutes, 0) }), minutes, ownerId);
  const showAi = rows.some((row) => row.ai !== undefined);
  return (
    <div className="hc-table-wrap" role="region" aria-label="Team" tabIndex={0}>
      <table className="hc-table rv-team-summary">
        <thead>
          <tr>
            {["Person", "Age", "Claimed", "Tracked", ...(showAi ? ["AI"] : []), "Ore"].map((head) => (
              <th key={head}>{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.personId}>
              <th scope="row">
                <button type="button" className="hc-link text-left" title={`Show only ${row.name}'s work`} onClick={() => onPick(row.personId)}>
                  {row.name}
                </button>
              </th>
              <td>{row.ageWarning ? <Badge tone="danger">{row.age ?? "missing"}</Badge> : row.age}</td>
              <td>
                <Mono>{row.claimed}h</Mono>
                {row.earlier > 0 && <span className="hc-caption text-xs"> +{row.earlier}h earlier</span>}
              </td>
              <td>
                <Mono>{row.tracked}</Mono>
              </td>
              {showAi && (
                <td>
                  {row.ai}
                  {/* The reviewer's own figure, where the check saw nothing. */}
                  {row.ai === "not checked" && (typed?.[row.personId]?.ai ?? 0) > 0 && <span className="hc-caption text-xs"> · {typed![row.personId]!.ai}h typed</span>}
                </td>
              )}
              <td>
                <Mono>{ore.get(row.personId) ?? 0}</Mono>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
