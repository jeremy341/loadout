import Link from "next/link";
import { COUPON_LEVELS } from "@/lib/platform/requisitions";
import { hoursForLevel, type Hours, type Track } from "@/lib/platform/progress";
import { REQUISITION_MIN_ORE, REQUISITION_PERCENT } from "@/lib/platform/shop";

const hoursText = (value: number) => Math.round(value * 100) / 100;

// This track's six Field Requisitions on one perforated strip. A ready one is stuck on top as a tag and leads to the Shop. Spent
// tickets are not tied to a level (the record holds only the track), so the earliest ones are the ones stamped used.
export function TrackRequisitions({ track, hours, used, shopHref }: Readonly<{ track: Track; hours: Hours; used: number; shopHref: string }>) {
  const earned = COUPON_LEVELS.filter((level) => hours.approved >= hoursForLevel(level)).length;
  const spent = Math.min(used, earned);

  return (
    <section className="pf-reqs" aria-labelledby="reqs-heading">
      <div className="pf-reqs-head">
        <h2 id="reqs-heading">Field Requisitions</h2>
        <p>
          {REQUISITION_PERCENT}% off one {track} prize of {REQUISITION_MIN_ORE} Ore or more. One per order. <span className="pf-reqs-draft">Draft</span>
        </p>
      </div>
      <ol className="pf-reqs-slots pf-paper">
        {COUPON_LEVELS.map((level, index) => {
          const state = index < spent ? "used" : index < earned ? "ready" : index === earned ? "next" : "locked";
          const needed = hoursForLevel(level);
          // The next one fills from the ticket before it, with hours waiting for review hatched.
          const from = index > 0 ? hoursForLevel(COUPON_LEVELS[index - 1]) : 0;
          const fill = Math.min(100, Math.max(0, ((hours.approved - from) / (needed - from)) * 100));
          const pending = Math.min(100 - fill, (hours.pending / (needed - from)) * 100);
          const name = <span className="pf-req-level">LV.{level}</span>;
          return (
            <li key={level} className="pf-req" data-state={state}>
              {state === "ready" ? (
                <Link className="pf-req-take" href={shopHref}>
                  {name} <span className="pf-req-state">Spend it</span>
                </Link>
              ) : (
                <>
                  {name} <span className="pf-req-state">{state === "used" ? "Used" : state === "next" ? `${hoursText(needed - hours.approved)} H to go` : `at ${needed} H`}</span>
                </>
              )}
              {state === "next" ? (
                <span className="pf-req-bar" aria-hidden="true">
                  <span className="pf-strip-bar-fill" style={{ width: `${fill}%` }} />
                  {pending > 0 ? <span className="pf-strip-bar-pending" style={{ left: `${fill}%`, width: `${pending}%` }} /> : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
