import type { Mark } from "@/lib/platform/program-markers";
import { MIN_GROUP, type ProgramStats, type StatRange } from "@/lib/platform/program-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart, type Tip } from "./charts";
import { chartMarkers } from "./charts/markers";
import { beforeWords, dayLabel, plural, shareOf, trackColor, versus, windowWords } from "./charts/tips";
import { Grid, MarkerNote, Missing, NoData, type Section } from "./tabs/Blank";

// The change against the window before. Says nothing when there is nothing to compare with.
function Change({ by, days, unit = "" }: { by: number | null; days: number; unit?: string }) {
  if (by === null) return null;
  return <span className="ps-change">{versus(by, beforeWords(days), unit)}</span>;
}

export function Overview({ stats, range, marks }: { stats: ProgramStats; range: StatRange; marks: Mark[] }) {
  const { days, totals, changes, turnaround } = stats;
  const labels = stats.signups.map((row) => dayLabel(row.day));
  const markers = chartMarkers(stats.signups.map((row) => ({ from: row.day, to: row.day })), marks);
  // The same day of the window before, for the tooltips.
  const then = (i: number) => dayLabel(new Date(Date.parse(`${stats.signups[i]!.day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10));

  const signupTips: Tip[] = stats.signups.map((row, i) => ({
    title: labels[i]!,
    value: plural(row.count, "signup"),
    share: shareOf(row.count, totals.signups, windowWords(days)),
    change: changes.signups === null ? undefined : versus(row.count - stats.signupsBefore[i]!, then(i)),
  }));
  const shipTips: Tip[] = stats.ships.map((row, i) => ({
    title: labels[i]!,
    value: plural(row.count, "ship"),
    share: shareOf(row.count, totals.ships, windowWords(days)),
    change: changes.ships === null ? undefined : versus(row.count - stats.shipsBefore[i]!, then(i)),
    rows: row.tracks.filter((t) => t.count > 0).map((t) => ({ label: t.track, value: String(t.count), color: trackColor(t.track) })),
  }));
  const trackSeries = stats.tracks.map((t, k) => ({ name: t.track, color: trackColor(t.track), values: stats.ships.map((row) => row.tracks[k]!.count) }));
  const verdicts = stats.reviewers.reduce((sum, r) => sum + r.verdicts, 0);
  const weeks = [...stats.cohorts].reverse();
  const rate = (row: { joined: number; shipped: number }) => (row.joined >= MIN_GROUP ? Math.round((row.shipped / row.joined) * 100) : null);

  const top: Section[] = [
    {
      name: "Signups",
      empty: totals.signups === 0,
      card: (
        <Card>
          <CardHeader title="Signups" />
          <div className="ps-solo">
            <TrendChart key={days} caption="Signups per day" markers={markers} labels={labels} tips={signupTips} filled height={136} series={[{ name: "Signups", color: "var(--ps-signups)", values: stats.signups.map((r) => r.count) }]} />
          </div>
        </Card>
      ),
    },
    {
      name: "Ships",
      empty: totals.ships === 0,
      card: (
        <Card>
          <CardHeader title="Ships" />
          <TrendChart key={days} caption="Ships per day by track" markers={markers} labels={labels} tips={shipTips} stacked series={trackSeries} height={136} />
        </Card>
      ),
    },
  ];
  const cohortCard: Section = {
    name: "Signups who shipped",
    empty: stats.cohorts.every((row) => row.joined === 0),
    card: (
      <Card>
        <CardHeader title="Signups who shipped" action={<span className="hc-caption">By week joined, shipped to date</span>} />
        <div className="ps-scroll">
          <BarList
            key={days}
            caption="Signups and how many shipped, by week joined"
            bars={weeks.map((row, i) => {
              const now = rate(row);
              const last = i > 0 ? rate(weeks[i - 1]!) : null;
              return {
                name: dayLabel(row.from),
                value: row.joined,
                fill: now === null ? 0 : row.shipped,
                color: "var(--ps-signups)",
                label: now === null ? String(row.joined) : `${now}%`,
                tip: {
                  title: `Joined ${dayLabel(row.from)} to ${dayLabel(row.to)}`,
                  value: now === null ? plural(row.joined, "signup") : `${row.shipped} of ${row.joined} shipped`,
                  share: now === null ? undefined : `${now}% of that week`,
                  change: now === null || last === null ? undefined : versus(now - last, "the week before", " pts"),
                  note: now === null && row.joined > 0 ? `Under ${MIN_GROUP} signups: shipping is not shown.` : undefined,
                },
              };
            })}
          />
        </div>
      </Card>
    ),
  };
  const bottom: Section[] = [
    {
      name: "Ships by track",
      empty: totals.ships === 0,
      card: (
        <Card>
          <CardHeader title="Ships by track" />
          <DonutChart
            key={days}
            caption="Ships by track"
            total={totals.ships}
            unit="ships"
            slices={stats.tracks.map((t) => ({
              name: t.track,
              value: t.count,
              color: trackColor(t.track),
              tip: {
                title: t.track,
                value: plural(t.count, "ship"),
                share: shareOf(t.count, totals.ships, "ships"),
                change: versus(t.change, beforeWords(days)),
                note: t.track === "Other" ? `Tracks with under ${MIN_GROUP} builders, and ships with no track.` : undefined,
              },
            }))}
          />
        </Card>
      ),
    },
    cohortCard,
    {
      name: "Reviewers",
      empty: stats.reviewers.length === 0,
      card: (
        <Card>
          <CardHeader title="Reviewers" action={<span className="hc-caption">Verdicts</span>} />
          <div className="ps-scroll">
            <BarList
              key={days}
              caption="Verdicts per reviewer"
              bars={stats.reviewers.map((r) => ({
                name: r.name,
                value: r.verdicts,
                color: "var(--ps-signups)",
                tip: {
                  title: r.name,
                  value: plural(r.verdicts, "verdict"),
                  share: shareOf(r.verdicts, verdicts, "the verdicts listed"),
                  change: versus(r.change, beforeWords(days)),
                  rows: [{ label: "Pay", value: `${r.payOre} Ore` }],
                },
              }))}
            />
          </div>
        </Card>
      ),
    },
  ];

  if (totals.signups === 0 && totals.ships === 0 && stats.reviewers.length === 0) {
    return (
      <>
        <NoData range={range} tab="overview" line="Signups, ships and verdicts appear here as they happen." />
        <Grid className="ps-two" title="As it stands now" sections={[cohortCard]} />
      </>
    );
  }

  return (
    <>
      <StatTiles>
        <StatTile label="Signups" value={totals.signups} hint={<Change by={changes.signups} days={days} />} />
        <StatTile
          label="Ships"
          value={totals.ships}
          hint={
            <>
              <Change by={changes.ships} days={days} />
              <span className="ps-change">One per project, its latest</span>
            </>
          }
        />
        {turnaround.medianHours !== null && (
          <StatTile
            label="Median to first pass"
            value={`${turnaround.medianHours}h`}
            hint={
              <>
                <Change by={changes.medianHours} days={days} unit="h" />
                <span className="ps-change">
                  {turnaround.ships} of {totals.ships} ships reviewed
                </span>
              </>
            }
          />
        )}
        {turnaround.averageHours !== null && <StatTile label="Average to first pass" value={`${turnaround.averageHours}h`} hint={<Change by={changes.averageHours} days={days} unit="h" />} />}
      </StatTiles>

      <Grid className="ps-two" sections={top} />
      <Grid className="ps-three" sections={bottom} />
      <MarkerNote shown={markers.length > 0 && (totals.signups > 0 || totals.ships > 0)} />
      <Missing sections={[...top, ...bottom]} />
    </>
  );
}
