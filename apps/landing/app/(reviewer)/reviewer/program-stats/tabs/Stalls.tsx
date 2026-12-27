import { STALL_DAYS, type StallStats, type StallStep } from "@/lib/platform/program-stall-stats";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList } from "../charts";
import { plural, shareOf, trackColor } from "../charts/tips";
import { Grid, type Section } from "./Blank";

const STEPS: { key: keyof StallStats; name: string; title: string }[] = [
  { key: "unshipped", name: "Started, not shipped", title: "Started, not shipped" },
  { key: "changes", name: "Changes not resubmitted", title: "Changes not resubmitted" },
  { key: "noOrder", name: "Approved, no order", title: "Approved, no order" },
];

function StepCard({ title, step }: { title: string; step: StallStep }) {
  const count = step.count ?? 0;
  return (
    <Card>
      <CardHeader title={title} action={<span className="hc-caption">{plural(count, "project")}, median {step.medianDays} days</span>} />
      <BarList
        caption={`${title}: projects waiting by track`}
        bars={step.tracks.map((row) => ({
          name: row.track,
          value: row.count,
          color: trackColor(row.track),
          label: `${row.count} · ${row.medianDays}d`,
          tip: { title: row.track, value: plural(row.count, "project"), share: shareOf(row.count, count, "this step"), rows: [{ label: "Median wait", value: `${row.medianDays} days` }] },
        }))}
      />
    </Card>
  );
}

export const stallSections = (stats: StallStats): Section[] =>
  STEPS.map(({ key, name, title }) => ({ name, empty: !stats[key].count, withheld: stats[key].count === null, card: <StepCard title={title} step={stats[key]} /> }));

export function Stalls({ sections }: { sections: Section[] }) {
  if (sections.every((section) => section.empty)) return null;
  return (
    <>
      <Grid className="ps-three" title="Where projects stall" sections={sections} />
      <p className="hc-caption ps-note">As of now, waiting {STALL_DAYS} days or more (a provisional value). Bars: projects and median days.</p>
    </>
  );
}
