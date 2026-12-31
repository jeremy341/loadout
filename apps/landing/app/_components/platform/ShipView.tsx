import Link from "next/link";
import type { ComponentProps } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { NOT_SUBMITTABLE_STATUSES } from "@/lib/platform/project-status";
import { ProjectCover } from "./ProjectCover";
import { ShipPanel } from "./ShipPanel";
import "./ship.css";

type Props = Omit<ComponentProps<typeof ShipPanel>, "doneHref"> & { cover: ComponentProps<typeof ProjectCover>["cover"] };

const tenths = (minutes: number) => Math.round(minutes / 6) / 10;
const hours = (minutes: number, kind: string) => `${tenths(minutes)} ${kind} ${tenths(minutes) === 1 ? "hour" : "hours"}`;

// The ship page as it is drawn, without its reads (brief .ulpi/design/focus-and-sign-in.md, Ship): the way back, what is being shipped,
// then ShipPanel with the work and the one primary action.
export function ShipView({ cover, ...ship }: Readonly<Props>) {
  const { projectTitle, status, track, estimate, approvedMinutes = 0, isUpdate, base } = ship;
  const submittable = !NOT_SUBMITTABLE_STATUSES.includes(status);
  const decided = status === "approved" || status === "banned";
  const back = `${base}#ship`;
  const facts = [
    track ?? "Track not picked",
    decided ? hours(approvedMinutes, "approved") : hours(estimate.minutes, "new"),
    submittable && isUpdate ? "Update ship, only new hours pay" : null,
  ].filter(Boolean);
  return (
    <div className="pf-ship-page" data-focus-width="ship">
      <Link className="pf-back" href={back}>
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to {projectTitle}
      </Link>
      <div className="pf-ship-top">
        <div className="pf-ship-cover">
          <ProjectCover status={status} track={track} hours={{ approved: tenths(approvedMinutes), pending: 0 }} depth={false} badges={false} cover={cover} title={projectTitle} />
        </div>
        <div className="pf-ship-what">
          <PageHeader title={submittable ? "Submit for review" : "Ship status"} lead={<strong>{projectTitle}</strong>} />
          <p className="pf-ship-what-facts">{facts.map((fact) => <span key={fact}>{fact}</span>)}</p>
        </div>
      </div>
      <ShipPanel {...ship} doneHref={back} />
    </div>
  );
}
