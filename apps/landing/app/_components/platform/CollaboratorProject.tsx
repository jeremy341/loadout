import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { collaborationFor } from "@/lib/platform/collaborators-data";
import { db } from "@/lib/platform/db";
import { hackatimePanelData } from "@/lib/platform/hackatime/oauth-data";
import { SOFTWARE_TRACKS } from "@/lib/platform/projects";
import { isLocked } from "@/lib/platform/ship";
import { CollaboratorPlace } from "./CollaboratorPlace";
import { PublicProject } from "./PublicProject";
import { TeamHackatime } from "./TeamHackatime";

// What a collaborator sees at the project's own address, which is where the invite notification points: their place on the project
// (accept, decline or leave) above the public view of it. A teammate on an open software project also adds their own Hackatime
// projects here. The journal, ship and settings pages stay the owner's. Returns null for
// someone with no place on the project, so the caller can answer 404.
export async function CollaboratorProject({ id, viewerId }: Readonly<{ id: string; viewerId: string }>) {
  const place = await collaborationFor(viewerId, id);
  if (!place) return null;
  const project = await PublicProject({ id, viewerId, embedded: true });
  const own = place.status === "accepted" ? await db().project.findUnique({ where: { id }, select: { track: true, status: true } }) : null;
  const tracked = own !== null && !isLocked(own.status) && (SOFTWARE_TRACKS as readonly string[]).includes(own.track ?? "");
  const hackatime = tracked ? await hackatimePanelData(viewerId) : null;
  const kept = tracked ? (await db().hackatimeProject.findMany({ where: { projectId: id, personId: viewerId }, select: { name: true } })).map((row) => row.name) : [];

  return (
    <div className="pf-column">
      <Link className="pf-back" href="/dashboard/projects">
        <svg viewBox="0 0 12 12" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
          <path d="M1 5h10v2H1zM3 3h2v2H3zM3 7h2v2H3z" />
        </svg>
        Back to projects
      </Link>
      <h1 className="pf-z-title">{place.title}</h1>
      <Panel title="Your place on this project">
        <CollaboratorPlace projectId={id} title={place.title} status={place.status} owner={place.ownerHandle} />
      </Panel>
      {hackatime && (
        <Panel title="Your coding time">
          <TeamHackatime projectId={id} data={hackatime} kept={kept} />
        </Panel>
      )}
      {project}
    </div>
  );
}
