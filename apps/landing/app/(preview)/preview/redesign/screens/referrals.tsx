import { ReferralsView } from "@/app/_components/platform/ReferralsView";
import { PreviewShell } from "./shell";

// The page as it is today: nobody can be referred yet, so the list is empty here too.
export default function ReferralsScreen() {
  return (
    <PreviewShell current="/dashboard/referrals">
      <ReferralsView builders={[]} />
    </PreviewShell>
  );
}
