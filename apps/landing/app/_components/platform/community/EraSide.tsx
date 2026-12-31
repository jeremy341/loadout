import Link from "next/link";
import { formatEraNumber } from "@/lib/platform/community";
import type { EraContribution } from "@/lib/platform/community-data";

// The projects that added Era Points most recently, each led by what it added. It is a feed, not a ranking. With nothing to list the
// page leaves it out.
export function EraLatest({ latest }: Readonly<{ latest: readonly EraContribution[] }>) {
  return (
    <section className="cm-latest pf-paper pf-z-sheet" aria-labelledby="cm-latest-title">
      <h2 id="cm-latest-title" className="pf-z-heading">Latest power added</h2>
      <ul className="cm-latest-list">
        {latest.map((entry) => (
          <li key={entry.id}>
            <span className="cm-latest-points">
              +{formatEraNumber(entry.points)}
              <span className="pf-sr"> Era Points</span>
            </span>{" "}
            <span className="cm-latest-name">
              <Link href={`/dashboard/explore/${entry.id}`}>{entry.title}</Link>
              {entry.handle ? <span className="cm-latest-by"> by {entry.handle}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
