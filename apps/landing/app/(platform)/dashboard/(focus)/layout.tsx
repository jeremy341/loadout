import { FocusFrame } from "@/components/shell/FocusFrame";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { ImpersonationBanner } from "@/app/_components/platform/ImpersonationBanner";
import { PlatformNotice } from "@/app/_components/platform/PlatformNotice";
import { databaseConfigured } from "@/lib/platform/db";
import { readViewer } from "@/lib/platform/session";

// Focused task pages (the project wizard, Ship, the journal writer). They sit outside the shell, so they draw no sidebar and no topbar. The same
// viewer and database checks as the shell apply, so a signed-out visitor never reaches the task.
// The shell depends on the server's configuration, so this layout renders on each request too (see the shell layout).
export const dynamic = "force-dynamic";

export default async function FocusLayout({ children }: { children: React.ReactNode }) {
  if (!databaseConfigured()) {
    return (
      <PlatformNotice title="Not connected">
        This environment has no database, so the participant platform cannot load. Set DATABASE_URL to run it locally.
      </PlatformNotice>
    );
  }
  const viewer = await readViewer();
  if (!viewer) {
    return (
      <FocusFrame>
        <PageHeader title="Sign in to continue" lead="The participant platform uses your Hack Club account." />
        <Button variant="primary" href="/dashboard/sign-in" className="pf-focus-gate-action">
          Go to sign-in
        </Button>
      </FocusFrame>
    );
  }
  return (
    <FocusFrame>
      <ImpersonationBanner />
      {children}
    </FocusFrame>
  );
}
