import type { Metadata } from "next";
import { NewProjectWizard } from "@/app/_components/platform/NewProjectWizard";
import { eligibilityRefusal } from "@/lib/platform/eligibility-gate";
import { hackatimePanelData } from "@/lib/platform/hackatime/oauth-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "New project - LOADOUT" };

// The project creation wizard: five steps on one page (design brief .ulpi/design/focus-and-sign-in.md). Old projects with no
// track are not affected; a new project always has one.
function connectionNotice(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  if (value === "connected") return "Hackatime is connected. Your project list is ready.";
  if (value === "sync-failed") return "Hackatime is connected, but LOADOUT could not read project data yet. Try Refresh.";
  if (value === "denied") return "You cancelled the Hackatime connection.";
  if (value === "session-expired") return "Your session expired. Sign in again before connecting Hackatime.";
  if (value === "read-only") return "This is a read-only view of the builder's account. The Hackatime link was not changed.";
  if (value === "not-configured") return "Hackatime linking is not configured in this staging environment.";
  if (value === "in-use") return "That Hackatime account is already linked to another LOADOUT account.";
  if (value === "other-account") return "Your projects already use the connected Hackatime account, so it can't be switched.";
  if (value === "server-error") return "LOADOUT could not start the Hackatime connection. Try again later.";
  if (value === "invalid-state" || value === "provider-failed") return "Hackatime could not be connected. Try again later.";
  return null;
}

export default async function NewProjectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireViewer();
  const refusal = await eligibilityRefusal(viewer);
  if (refusal) {
    return (
      <>
        <h1>New project</h1>
        <p className="pf-lead">{refusal}</p>
      </>
    );
  }
  const [hackatime, params] = await Promise.all([hackatimePanelData(viewer.id), searchParams]);
  return <NewProjectWizard hackatime={hackatime} hackatimeNotice={connectionNotice(params.hackatime)} />;
}
