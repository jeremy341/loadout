import { requirePage } from "@/reviewer-dash/lib/guard";
import { getStaffSettings, staffSettingsKept } from "@/reviewer-dash/lib/db";
import { databaseConfigured } from "@/lib/platform/db";
import { ButtonLink, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { listFlagRows } from "./flag-rows";
import SettingsClient from "./SettingsClient";
import "./settings.css";

export const dynamic = "force-dynamic";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const access = await requirePage("staff");
  const settings = await getStaffSettings(access.session.personId);
  const kept = staffSettingsKept();
  const durable = databaseConfigured();
  // The Flags section is for owners only: the write action (setFlagState) is owner-only on the server, so nothing is shown to a
  // role that could not use it. Everyone else gets the page they had, with no flag rows loaded.
  const flags = access.isOwner ? await listFlagRows() : null;

  return (
    <div className="max-w-6xl">
      <PageHeader
        title="Settings"
        actions={
          <ButtonLink href="/mcp" variant="outline" size="sm" icon="code">
            MCP access
          </ButtonLink>
        }
      />
      <SettingsClient initial={settings} account={{ name: access.session.name, slackId: access.session.slackId === access.session.personId ? null : access.session.slackId }} canEditReviewMacros={access.isReviewer || access.isOwner} flags={flags} kept={kept} durable={durable} />
    </div>
  );
}
