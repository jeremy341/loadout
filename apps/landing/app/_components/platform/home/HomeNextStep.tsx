import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { homeNextStep } from "@/lib/platform/home-data";
import { NEW_PROJECT_HREF } from "../NewProjectLink";
import { PixelSprite } from "../PixelSprite";
import { TRACK_SPRITES } from "../TrackIcon";

// The lead sheet of the home page: the newest unfinished project, how far its ship checks are and what it needs, or the way to start
// one. One primary action.
export async function HomeNextStep({ viewer }: Readonly<{ viewer: { id: string; email: string } }>) {
  const project = await homeNextStep(viewer);
  return (
    <section className="pf-home-next pf-paper" aria-labelledby="pf-home-next-label">
      <PixelSprite className="pf-home-art pf-z-ornament" name={(project?.track && TRACK_SPRITES[project.track.toLowerCase()]) || "ore-cart"} />
      <div className="pf-home-next-text">
        <h2 id="pf-home-next-label" className="pf-z-heading">Next step</h2>
        <h3 className="pf-home-next-title">
          {project ? <Link href={`/dashboard/projects/${project.id}`}>{project.title}</Link> : "Nothing in progress"}
        </h3>
        {project ? (
          <p className="pf-home-facts">
            {project.track ? `${project.track} · ` : null}
            {project.loggedHours} H logged
          </p>
        ) : null}
        {project?.checks ? (
          <>
            <span className="pf-home-checks" aria-hidden="true">
              {Array.from({ length: project.checks.total }, (_, index) => (
                <i key={index} data-on={index < project.checks!.passed ? "true" : undefined} />
              ))}
            </span>
            <p className="pf-home-facts">{project.checks.passed} of {project.checks.total} ship checks done.</p>
          </>
        ) : null}
        <p className="pf-home-need">{project ? project.step.text : "Pick a track and give it a name."}</p>
        <div className="pf-home-actions">
          <Button variant="primary" size="lg" href={project ? project.step.href : NEW_PROJECT_HREF}>
            {project ? project.step.label : "Start a project"}
          </Button>
          {project && project.checks && !project.step.href.endsWith("/journal/new") ? (
            <Button size="lg" href={`/dashboard/projects/${project.id}/journal/new`}>New journal entry</Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
