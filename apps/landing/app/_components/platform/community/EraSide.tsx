import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ERA_BONUS_PERCENT, SAMPLE_ERA, eraProgress, formatEraNumber, type EraState } from "@/lib/platform/community";
import type { EraContribution } from "@/lib/platform/community-data";

// Under the Era panel: what the viewer has added, the sealed box for what the goal opens, and the projects that added Era Points
// most recently. None of it names another Era, and none of it ranks anyone.
export function EraSide({ yours, latest, state = SAMPLE_ERA }: Readonly<{ yours: number; latest: readonly EraContribution[]; state?: EraState }>) {
  const ready = eraProgress(state).status === "ready";
  return (
    <>
      <div className="cm-era-pair">
        <section className="pf-paper pf-z-sheet cm-yours" aria-labelledby="cm-yours-title">
          <h2 id="cm-yours-title" className="pf-z-heading">Your part</h2>
          <p className="cm-yours-figure">
            <span className="pf-z-figure">{formatEraNumber(yours)}</span>{" "}
            <span className="pf-z-label">{yours === 1 ? "Era Point" : "Era Points"} from your approved hours</span>
          </p>
          <p>Era projects will earn +{ERA_BONUS_PERCENT}% Ore when they are approved.</p>
          <Button variant="primary" href="/dashboard/projects/new">Start a project</Button>
        </section>

        <section className="pf-paper pf-z-sheet cm-sealed" aria-labelledby="cm-sealed-title">
          <h2 id="cm-sealed-title" className="pf-z-heading">When the goal is hit</h2>
          <div className="cm-sealed-box">
            <p className="cm-sealed-mark" aria-hidden="true">?</p>
            <p>{ready ? "Sealed until the owner advances the Era." : "Sealed. What comes next is a surprise."}</p>
          </div>
        </section>
      </div>

      <section className="pf-paper pf-z-sheet cm-latest" aria-labelledby="cm-latest-title">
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
    </>
  );
}
