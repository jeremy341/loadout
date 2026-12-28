import { FocusFrame } from "@/components/shell/FocusFrame";
import { ShipView } from "@/app/_components/platform/ShipView";
import { checkShip, firstTriggerBlocker } from "@/lib/platform/ship-gate";
import { shipEstimate, shipNewMinutes } from "@/lib/platform/ship-summary";

// Drill Bot's second ship, half an hour short. The checks come from the real gate with made-up answers, so the rows are the real ones.
const APPROVED_MINUTES = 600;
const project = {
  status: "draft",
  isUpdate: true,
  track: "Hardware",
  description: "A desk drill that keeps itself level and stops when the hole is through.",
  repoUrl: "https://github.com/drillbit/drill-bot",
  demoUrl: "https://youtu.be/drillbot-demo",
};
const text = "Rebuilt the motor mount with thicker walls and tested it on 12 mm pine. ".repeat(20);
const work = [
  { hours: 10, body: text, photos: 3, approved: true },
  { hours: 3, body: text, photos: 1, approved: false },
  { hours: 1.5, body: text, photos: 1, approved: false },
];
const readmeText = `![Drill Bot](https://example.com/drill-bot.jpg) ${"A drill that keeps itself level while it works. ".repeat(20)}`;

export default function ShipScreen() {
  const ship = checkShip(project, work, new Date(0), {
    uploadsOn: true,
    hasCover: true,
    eligibilityRefusal: null,
    hasMailingAddress: true,
    readmeText,
    repoFiles: ["README.md", "bom.csv", "cad/mount.step", "cad/mount.f3d"],
    lapseRecordings: 2,
    priorApprovedMinutes: APPROVED_MINUTES,
    finishedBuild: true,
  });
  return (
    <FocusFrame>
      <ShipView
        projectId="drill-bot"
        projectTitle="Drill Bot"
        track={project.track}
        cover={null}
        capabilityStatement={null}
        aiUseCategories={["no-ai"]}
        aiEstimatedPercent={null}
        aiGeneratedDescription={null}
        base="/dashboard/projects/drill-bot"
        repoUrl={project.repoUrl}
        estimate={shipEstimate(APPROVED_MINUTES, shipNewMinutes(work))}
        status="draft"
        items={ship.items}
        triggerReason={firstTriggerBlocker(ship)?.message ?? null}
        needsNote
        reviewNote={null}
        approvedMinutes={APPROVED_MINUTES}
        isUpdate
      />
    </FocusFrame>
  );
}
