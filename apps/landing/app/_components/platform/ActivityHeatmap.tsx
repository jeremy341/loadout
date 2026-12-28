import { Panel } from "@/components/ui/Panel";
import { monthLabels, heatmapSummary, heatmapWeeks, PROFILE_HEATMAP_WEEKS } from "@/lib/platform/activity";
import { HeatmapGrid } from "./HeatmapGrid";
import "./heatmap.css";

// A titled activity Panel: the 12 week grid, and beside it (under it on a phone) the streak and hours, a Less to More legend and an
// empty-state line.
export function ActivityHeatmap({ totals, now, own }: Readonly<{ totals: Record<string, number>; now: Date; own: boolean }>) {
  const weeks = heatmapWeeks(totals, now, "UTC", PROFILE_HEATMAP_WEEKS);
  const labels = monthLabels(weeks);
  const stats = heatmapSummary(weeks, totals, now);

  return (
    <Panel title="Activity" className="pf-hm-panel" bodyClassName="pf-hm-panel-body">
      <div className="pf-hm">
        <HeatmapGrid weeks={weeks} labels={labels} />

        <div className="pf-hm-side">
          <p className="pf-hm-stats">
            {stats.current > 0 ? (
              <span>
                <strong className="pf-hm-hot">{stats.current}</strong> day streak
              </span>
            ) : null}
            {stats.best > 1 && stats.best !== stats.current ? (
              <span>
                <strong>{stats.best}</strong> best streak
              </span>
            ) : null}
            <span>
              <strong>{Math.round(stats.hours * 10) / 10}</strong> hrs
            </span>
          </p>
          <div className="pf-hm-legend" aria-hidden="true">
            <span>Less</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <span className="pf-hm-cell pf-hm-key-cell" data-level={level} key={level} />
            ))}
            <span>More</span>
          </div>
          {stats.loggedDays === 0 ? (
            <p className="pf-hm-empty">{own ? "Add a journal entry to fill up your heatmap." : "No hours logged yet."}</p>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}
