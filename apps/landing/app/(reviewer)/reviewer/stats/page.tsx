/* eslint-disable @next/next/no-img-element */
import { requirePage } from "@/reviewer-dash/lib/guard";
import { loadStats, type StatsPageData } from "@/reviewer-dash/lib/deskViews";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { GrowthChart } from "@/reviewer-dash/app/_components/GrowthChart";
import { Card, Icon, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { isAllowedImageSrc } from "@/reviewer-dash/lib/safeUrl";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Stats",
  description: "Approved projects, hours and Ore across LOADOUT builders.",
};

export default async function StatsPage() {
  // Pixl serves this page to everyone; here it is the owner's (the reviewer site is closed to anyone without a role).
  await requirePage("owner");
  const loaded = await loadStats(30);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="LOADOUT"
        title="Stats"
        description="Teenagers building real tools, systems, compute and hardware, earning Ore for approved hours."
      />

      {loaded.source === "unavailable" ? (
        <NotAvailableYet>No database is connected, so there are no figures to show yet.</NotAvailableYet>
      ) : (
        <>
          {loaded.source === "sample" && <DataNote kind="sample">These figures count fixture records.</DataNote>}
          <StatsBody stats={loaded.data.stats} gallery={loaded.data.gallery} />
        </>
      )}
    </div>
  );
}

function StatsBody({ stats, gallery }: StatsPageData) {
  const n = (v: number) => v.toLocaleString("en-US");
  return (
    <>
      <StatTiles>
        <StatTile label="Builders" value={n(stats.builders)} icon="people-3" />
        <StatTile label="Projects approved" value={n(stats.approvedProjects)} icon="check-circle" tone="success" />
        <StatTile label="In review right now" value={n(stats.inReview)} icon="view" tone="warning" />
        <StatTile label="Hours of making" value={n(stats.totalHours)} icon="clock" />
        <StatTile label="Ore earned" value={n(stats.oreEarned)} icon="grid" tone="info" />
        <StatTile label="Reviews done" value={n(stats.reviews)} icon="checkmark-all" />
      </StatTiles>

      <Card>
        <GrowthChart
          title="Ships per day (last 30 days)"
          series="projects"
          kind="daily"
          points={stats.shipsSeries}
        />
      </Card>

      {gallery.length > 0 && (
        <section>
          <h2 className="hc-section-title">Recently approved</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {gallery.map((p) => (
              <div key={p.id} className="hc-card block overflow-hidden" data-density="flush">
                {isAllowedImageSrc(p.image_url) ? (
                  <img src={p.image_url} alt="" referrerPolicy="no-referrer" className="h-36 w-full object-cover" />
                ) : (
                  <div className="hc-muted grid h-36 w-full place-items-center" style={{ background: "var(--sunken)" }}>
                    <Icon glyph="photo" size={40} />
                  </div>
                )}
                <div className="p-3">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="truncate text-xs hc-muted">
                    by {p.owner}
                    {p.approved_hours != null ? `, ${p.approved_hours}h` : ""}
                  </div>
                  {p.description && <div className="mt-1 line-clamp-2 text-xs hc-muted">{p.description}</div>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

    </>
  );
}
