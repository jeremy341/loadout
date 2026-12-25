import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { collaborationFor } from "@/lib/platform/collaborators-data";
import { CollaboratorPlace } from "./CollaboratorPlace";
import { PublicProject } from "./PublicProject";

// What a collaborator sees at the project's own address, which is where the invite notification points: their place on the project
// (accept, decline or leave) above the public view of it. The journal, ship and settings pages stay the owner's. Returns null for
// someone with no place on the project, so the caller can answer 404.
export async function CollaboratorProject({ id, viewerId }: Readonly<{ id: string; viewerId: string }>) {
  const place = await collaborationFor(viewerId, id);
  if (!place) return null;
  const project = await PublicProject({ id, viewerId, embedded: true });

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
      {project}
    </div>
  );
}
