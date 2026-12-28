import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ERA_BONUS_PERCENT, eraProgress, formatEraNumber, type EraSummary } from "@/lib/platform/community";
import type { EraContribution } from "@/lib/platform/community-data";

// Beside the Era panel, one plate in two parts: what the viewer has added, and what happens when the goal is hit.
// None of it names another Era.
export function EraSide({ yours, state }: Readonly<{ yours: number; state: EraSummary }>) {
  const ready = eraProgress(state).status === "ready";
  return (
    <div className="cm-era-pair pf-plate">
      <section className="cm-yours" aria-labelledby="cm-yours-title">
        <h2 id="cm-yours-title" className="pf-z-heading">Your part</h2>
        <p className="cm-yours-figure">
          <span className="pf-z-figure">{formatEraNumber(yours)}</span>{" "}
          <span className="pf-z-label">{yours === 1 ? "Era Point" : "Era Points"} from your approved hours</span>
        </p>
        <p>Era projects will earn +{ERA_BONUS_PERCENT}% Ore when they are approved.</p>
        <Button variant="secondary" href="/dashboard/projects/new">Start a project</Button>
      </section>

      <section className="cm-sealed" aria-labelledby="cm-sealed-title">
        <h2 id="cm-sealed-title" className="pf-z-heading">When the goal is hit</h2>
        <p className="cm-sealed-line">
          <span className="cm-sealed-mark pf-slot" aria-hidden="true">?</span>
          <span>{ready ? "Sealed until the owner advances the Era." : "Sealed. What comes next is a surprise."}</span>
        </p>
        <p className="cm-sealed-links">
          <Link href="/docs/eras">How Eras work</Link>
          <Link href="/dashboard/ideas">Ideas</Link>
        </p>
      </section>
    </div>
  );
}

// The projects that added Era Points most recently. It is a feed, not a ranking.
export function EraLatest({ latest }: Readonly<{ latest: readonly EraContribution[] }>) {
  return (
    <section className="cm-latest cm-plate pf-plate" aria-labelledby="cm-latest-title">
      <h2 id="cm-latest-title" className="pf-z-heading">Latest power added</h2>
      {latest.length === 0 ? (
        <p className="cm-latest-empty">No approved project has added Era Points yet.</p>
      ) : (
        <ul className="cm-latest-list">
          {latest.map((entry) => (
            <li key={entry.id}>
              <span className="cm-latest-name">
                <Link href={`/dashboard/explore/${entry.id}`}>{entry.title}</Link>
                {entry.handle ? <span className="cm-latest-by"> by {entry.handle}</span> : null}
              </span>{" "}
              <span className="cm-latest-points">
                +{formatEraNumber(entry.points)}
                <span className="pf-sr"> Era Points</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
