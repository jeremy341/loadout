import { PlatformShell } from "@/components/shell/PlatformShell";
import { docsLayoutFor } from "@/lib/platform/docs-layout";
import { ledgerBalances } from "@/lib/platform/ledger-data";
import { getOwnProfile } from "@/lib/platform/profile-data";
import { DocsGuides } from "./DocsGuides";
import { docsViewer } from "./docs-viewer";
import { DocsShell } from "./docs-shell";
import { getDocsGroups } from "./docs-source";
import "./docs-embedded.css";
import { ConsoleGreeting } from "../_components/home/ConsoleGreeting";

// The Docs use the platform's faces (IBM Plex Mono for reading, Pixelify Sans for headings), loaded once by the root layout. Poppins is no
// longer loaded: nothing else on the site used it.

// The layout reads the session, so the pages are rendered for each request. A build without a database (the Nest deploy) never reaches
// that read and would prebuild them; the first revalidatePath("/", "layout") then re-renders one, finds the cookie read, and answers 500.
export const dynamic = "force-dynamic";

// A signed-in participant reads the docs inside the platform shell; a visitor gets the public docs layout. Same pages either way.
export default async function DocsLayout({ children }: { children: React.ReactNode }) {
  const groups = getDocsGroups();
  const viewer = await docsViewer();
  if (docsLayoutFor(viewer) === "platform" && viewer) {
    const [{ confirmed, pending }, profile] = await Promise.all([ledgerBalances(viewer.id), getOwnProfile(viewer.id)]);
    return (
      <div style={{ display: "contents" }}>
        <PlatformShell ore={confirmed} orePending={pending} handle={profile?.handle ?? null} avatar={profile?.avatar?.url ?? null} docsSide={<DocsGuides groups={groups} />}>
          <div className="docs-embedded" data-docs-layout="platform">
            {children}
          </div>
        </PlatformShell>
      </div>
    );
  }
  return <div style={{ display: "contents" }}><DocsShell groups={groups}>{children}</DocsShell><ConsoleGreeting /></div>;
}
