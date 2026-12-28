import { PlatformNotFound } from "@/app/_components/platform/not-found/PlatformNotFound";
import { PreviewShell } from "./shell";

export default function NotFoundScreen() {
  return (
    <PreviewShell current="/dashboard/missing">
      <PlatformNotFound variant="shell" />
    </PreviewShell>
  );
}
