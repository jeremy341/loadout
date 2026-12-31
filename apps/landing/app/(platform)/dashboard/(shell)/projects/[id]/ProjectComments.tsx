import { ProjectCommentsView } from "@/app/_components/platform/ProjectCommentsView";
import { listProjectComments } from "@/lib/platform/comments-data";

// The comment section of a public project: loads the comments the viewer may see (ProjectCommentsView draws them).
export async function ProjectComments({ projectId, viewerId, idPrefix = "" }: Readonly<{ projectId: string; viewerId: string; idPrefix?: string }>) {
  const { items, total, shown } = await listProjectComments(projectId, viewerId);
  return <ProjectCommentsView projectId={projectId} viewerId={viewerId} items={items} total={total} shown={shown} idPrefix={idPrefix} />;
}
