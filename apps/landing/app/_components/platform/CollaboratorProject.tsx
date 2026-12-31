import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { collaborationFor } from "@/lib/platform/collaborators-data";
import { db } from "@/lib/platform/db";
import { hackatimePanelData } from "@/lib/platform/hackatime/oauth-data";
import { SOFTWARE_TRACKS } from "@/lib/platform/projects";
import { isLocked } from "@/lib/platform/ship";
import { BackLink } from "./BackLink";
import { CollaboratorPlace } from "./CollaboratorPlace";
import { PublicProject } from "./PublicProject";
import { TeamHackatime } from "./TeamHackatime";
import "./project-page.css";
import "./project-show.css";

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
      <BackLink href="/dashboard/projects">Back to projects</BackLink>
      <PageHeader title={place.title} />
      <div className="pf-wb-pair">
        <Panel title="Your place on this project">
          <CollaboratorPlace projectId={id} title={place.title} status={place.status} owner={place.ownerHandle} />
        </Panel>
        {hackatime ? (
          <Panel title="Your coding time">
            <TeamHackatime projectId={id} data={hackatime} kept={kept} />
          </Panel>
        ) : null}
      </div>
      {project}
    </div>
  );
}
