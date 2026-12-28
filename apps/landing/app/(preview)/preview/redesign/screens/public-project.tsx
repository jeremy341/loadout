import { ProjectCommentsView } from "@/app/_components/platform/ProjectCommentsView";
import { PublicProjectView } from "@/app/_components/platform/PublicProjectView";
import { ENTRIES, PHOTOS } from "./drill-bot";
import { PreviewShell } from "./shell";

const comments = [
  { id: "c1", authorId: "moss", authorHandle: "moss", body: "The tilt filter is neat. Does it still hold when the bit catches?", createdAt: new Date("2026-12-12T10:00:00Z") },
  { id: "c2", authorId: "drillbit", authorHandle: "drillbit", body: "Mostly. It drifts for a second and then settles.", createdAt: new Date("2026-12-12T15:30:00Z") },
];

// Drill Bot as another builder sees it.
export default function PublicProjectScreen() {
  return (
    <PreviewShell current="/dashboard/explore">
      <PublicProjectView
        project={{ id: "drill-bot", title: "Drill Bot", description: "A small rig that keeps its own drill level while it cuts, built from two motors and a tilt sensor.", track: "Hardware", status: "logging", repoUrl: "https://github.com/drillbit/sample", demoUrl: null, createdAt: new Date("2026-12-01T09:00:00Z"), handle: "drillbit" }}
        own={false}
        hours={{ approved: 10, pending: 0 }}
        cover={null}
        kudos={{ count: 7, given: false }}
        saved={false}
        journal={ENTRIES}
        photos={PHOTOS}
        tools={[{ id: "use-1", note: "Reads the tilt sensor log while the drill runs.", tool: { id: "shaftfs", title: "shaftfs", ownerHandle: "juniper" } }]}
        users={[]}
        comments={<ProjectCommentsView projectId="drill-bot" viewerId="moss" items={comments} total={2} shown={2} />}
      />
    </PreviewShell>
  );
}
