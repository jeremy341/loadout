import { TrackView } from "@/app/_components/platform/TrackView";
import { trackXpFor } from "@/lib/platform/review-rules";
import { PreviewShell } from "./shell";

export default function TrackScreen() {
  return (
    <PreviewShell current="/dashboard/projects">
      <TrackView track="Systems" hours={{ approved: 28.5, pending: 3 }} xp={trackXpFor(1710)} />
    </PreviewShell>
  );
}
