import { TrackView } from "@/app/_components/platform/TrackView";
import { trackXpFor } from "@/lib/platform/review-rules";
import { PreviewShell } from "./shell";

export default function TrackScreen() {
  return (
    <PreviewShell current="/dashboard/projects">
      <TrackView track="Systems" hours={{ approved: 61.5, pending: 3 }} xp={trackXpFor(3690)} used={1} />
    </PreviewShell>
  );
}
