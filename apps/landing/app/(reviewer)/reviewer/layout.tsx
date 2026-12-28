import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/reviewer-dash/app/_ui/admin.css";
import "@/reviewer-dash/app/_ui/tokens.css";
import "@/reviewer-dash/app/reviewer-root.css";
import "@/reviewer-dash/app/_ui/rail.css";
import "@/reviewer-dash/app/_ui/controls.css";
import ReviewerNotice from "@/reviewer-dash/app/_ui/ReviewerNotice";
import ThemeToggle from "@/reviewer-dash/app/_ui/ThemeToggle";
import { databaseConfigured, db } from "@/lib/platform/db";
import { PREVIEW_COOKIE, readViewer, viewAsRoleKey } from "@/lib/platform/session";
import { PREVIEW_ACCOUNTS, localTestAccountsEnabled } from "@/lib/platform/local-accounts";
import { isReviewHost } from "@/lib/reviewer/host";
import { can, getAccess } from "@/reviewer-dash/lib/guard";
import { reviewerSamplesOn } from "@/reviewer-dash/lib/sample/availability";
import { getStaffSettings } from "@/reviewer-dash/lib/db";
import { navCountsSafe } from "@/reviewer-dash/lib/nav-counts";
import TopNav from "@/reviewer-dash/app/_ui/TopNav";
import { HubNavProvider } from "@/reviewer-dash/app/_ui/HubTabs";
import Sidebar from "@/reviewer-dash/app/_ui/Sidebar";
import { RailProvider, RailToggle } from "@/reviewer-dash/app/_ui/RailState";
import CommandPalette from "@/reviewer-dash/app/_ui/CommandPalette";
import Tooltips from "@/reviewer-dash/app/_ui/Tooltips";
import NavPending from "@/reviewer-dash/app/_ui/NavPending";
import ThemeBridge from "@/reviewer-dash/app/_ui/ThemeBridge";
import ViewAs from "@/reviewer-dash/app/_ui/ViewAs";
import VerdictNotice from "@/reviewer-dash/app/_ui/VerdictNotice";
import { SampleRowsProvider } from "@/reviewer-dash/app/_ui/DataScopeNote";
import SampleDataInfo from "@/reviewer-dash/app/_ui/SampleDataInfo";
import { buildNav } from "@/reviewer-dash/app/_ui/nav";
import { customOrdersEnabled } from "@/lib/platform/custom-orders";
import { Icon, Mono } from "@/reviewer-dash/app/_ui/ui";

// The reviewer site is staff-only and never indexed. The proxy already answers 404 for /reviewer on other hosts; the host is checked
// again here so the tree stays closed even if the proxy is bypassed or misconfigured.
// This is Pixl's app/layout.tsx, with the <html> and <body> left to LOADOUT's root layout (see ThemeBridge) and the Slack and
// Pixl-only parts removed. See reviewer-dash/ADJUSTMENTS.md.
export const metadata: Metadata = {
  title: { default: "LOADOUT Dashboard", template: "%s - LOADOUT Dashboard" },
  robots: { index: false, follow: false },
};

export default async function ReviewerLayout({ children }: { children: React.ReactNode }) {
  if (!isReviewHost((await headers()).get("host"))) notFound();
  if (!databaseConfigured()) {
    return (
      <ReviewerNotice title="Not connected">
        This environment has no database, so the reviewer site cannot load. Set DATABASE_URL to run it locally.
      </ReviewerNotice>
    );
  }
  // Anonymous visitors get the same plain 404 as anyone without a role: no "coming soon" page that advertises the site.
  const viewer = await readViewer();
  if (!viewer) notFound();
  // Everyone else gets the plain 404, so the site does not advertise itself. Each page checks staff again.
  const access = await getAccess();
  if (!access) notFound();

  const session = access.session;
  // A request made while Custom Orders were open still needs its tab.
  const customRequests = customOrdersEnabled() || (access.isOwner && (await db().customOrder.count().catch(() => 1)) > 0);
  const nav = buildNav(access, { showNTell: reviewerSamplesOn(), customRequests });
  // Everything the shell needs is resolved before the first byte is written. No Suspense boundary here: once the shell streams,
  // a page's 404/307 turns into a 200 with a meta refresh, which hides a denied page's real status from clients.
  const [{ counts, labels }, settings] = await Promise.all([navCountsSafe(access), getStaffSettings(session.personId)]);
  const firstName = session.name.split(" ")[0] || "Staff";
  // Development only: the "View as" menu exists only while local test accounts are on (never in production).
  const viewAs = localTestAccountsEnabled();
  const chosen = viewAs ? ((await cookies()).get(PREVIEW_COOKIE)?.value ?? process.env.LOADOUT_PREVIEW_ROLE) : "";
  // An unknown role signs the reader out; the menu says so rather than showing a builder or the owner they are not.
  const viewAsCurrent = viewAs ? viewAsRoleKey(chosen) : "";

  const sidebar = nav.layout === "sidebar";

  return (
    <div className="reviewer-root">
      <ThemeBridge theme={settings.theme} font={settings.font} monoFont={settings.monoFont} density={settings.compact ? "compact" : "normal"} />
      <div className="admin-shell">
        <Tooltips />
        <NavPending />
        <VerdictNotice />
        <a className="rv-skip" href="#main">
          Skip to content
        </a>
        <RailProvider enabled={sidebar}>
        <header className="hc-topbar sticky top-0 z-20">
          <div className="hc-topbar-inner rv-topbar-inner flex flex-wrap items-center gap-x-3 gap-y-2 py-2 sm:gap-x-4">
            <RailToggle />
            <Link href="/" className="flex shrink-0 items-center" aria-label="LOADOUT Dashboard">
              <span className="rv-brand" aria-hidden>
                <span className="rv-brand-mark">LOADOUT</span>
                <span className="rv-brand-name">Dashboard</span>
              </span>
            </Link>
            {!sidebar && <TopNav nav={nav} counts={counts} countLabels={labels} />}
            <div className="rv-topbar-search">
              <CommandPalette nav={nav} scope={access.isOwner ? "owner" : can(access, "fulfiller") ? (access.isReviewer ? "reviewer-fulfiller" : "fulfiller") : access.isReviewer ? "reviewer" : "pages"} confetti={settings.confetti} sound={settings.sound} />
            </div>
            {/* Beside the search, not inside the end cluster: on a phone it shares the search row, so the cluster keeps its width. */}
            {viewAs && (
              <ViewAs
                options={[{ key: "signed-out", label: "Signed out" }, ...PREVIEW_ACCOUNTS.map(({ key, label }) => ({ key, label }))]}
                current={viewAsCurrent}
              />
            )}
            <div className="rv-topbar-end flex min-w-0 max-w-full items-center justify-end gap-2 sm:gap-3">
              <span className="hidden text-sm 2xl:inline">
                <span className="font-medium">{firstName}</span>
                {session.slackId !== session.personId && (
                  <span className="hc-muted">
                    {" "}
                    (<Mono>{session.slackId}</Mono>)
                  </span>
                )}
              </span>
              {/* The page note and this control explain the reviewer sample-preview boundary. */}
              {reviewerSamplesOn() && <SampleDataInfo />}
              <ThemeToggle key={settings.theme} settings={settings} />
              <Link href="/settings" className="hc-btn hc-btn-ghost hc-btn-sm hc-btn-icon" title="Settings" aria-label="Settings">
                <Icon glyph="settings" size={20} />
              </Link>
              <form method="post" action="/api/auth/signout">
                <button type="submit" className="hc-btn hc-btn-ghost hc-btn-sm" title="Sign out" aria-label="Sign out">
                  <Icon glyph="door-leave" size={20} className="rv-topbar-icon" />
                  <span className="rv-topbar-word">Sign out</span>
                </button>
              </form>
            </div>
          </div>
        </header>
        {sidebar ? (
          <div className="rv-body">
            <Sidebar nav={nav} counts={counts} countLabels={labels} />
            <main id="main" tabIndex={-1} className="hc-main rv-main rv-page">
              <HubNavProvider nav={nav}><SampleRowsProvider on={reviewerSamplesOn()}>{children}</SampleRowsProvider></HubNavProvider>
            </main>
          </div>
        ) : (
          <main id="main" tabIndex={-1} className="hc-main rv-main rv-page">
            <HubNavProvider nav={nav}><SampleRowsProvider on={reviewerSamplesOn()}>{children}</SampleRowsProvider></HubNavProvider>
          </main>
        )}
        </RailProvider>
      </div>
    </div>
  );
}
