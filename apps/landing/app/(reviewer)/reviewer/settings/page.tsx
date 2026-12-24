import { requirePage } from "@/reviewer-dash/lib/guard";
import { getStaffSettings, staffSettingsKept } from "@/reviewer-dash/lib/db";
import { databaseConfigured } from "@/lib/platform/db";
import { Muted, PageHeader, TextLink } from "@/reviewer-dash/app/_ui/ui";
import { listFlagRows } from "./flag-rows";
import SettingsClient from "./SettingsClient";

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
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Settings" description={kept ? (durable ? "Your display and review preferences, saved to your account." : "Your display and review preferences. They are kept for this preview until the server restarts.") : "Your display and review preferences. They are not stored yet, so they apply until you reload the page."} />
      <Muted className="mb-4 block">
        To use the reviewer site from Claude Code or another MCP client, make a token on <TextLink href="/mcp">MCP access</TextLink>.
      </Muted>
      <SettingsClient initial={settings} account={{ name: access.session.name, slackId: access.session.slackId === access.session.personId ? null : access.session.slackId }} canEditReviewMacros={access.isReviewer || access.isOwner} flags={flags} kept={kept} durable={durable} />
    </div>
  );
}
