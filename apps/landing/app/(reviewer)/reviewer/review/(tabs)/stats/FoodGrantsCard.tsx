import { headers } from "next/headers";
import { siteBase } from "@/lib/platform/bot/outbox";
import { db } from "@/lib/platform/db";
import { REVIEWER_GRANT } from "@/lib/platform/food-grant";
import { foodGrantStatus } from "@/lib/platform/food-grant-data";
import { Badge, ButtonLink, Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";

// The viewer's own food grants: how far to the next one, and a link to buy one they have earned. Hidden when the owners have
// no food grant perk and the viewer never earned one.
export async function FoodGrantsCard({ personId }: Readonly<{ personId: string }>) {
  const [grants, item] = await Promise.all([
    foodGrantStatus(personId),
    db().shopItem.findFirst({ where: { id: REVIEWER_GRANT.id, active: true, deletedAt: null }, select: { baseOre: true } }),
  ]);
  if (grants.total === 0 && grants.claimed === 0) return null;
  // The shop is on the main site. Without its address configured, it is this host without the "review." label.
  const site = siteBase() || `//${((await headers()).get("host") ?? "").replace(/^review\./, "")}`;

  // How far along the current step is, from the last milestone passed to the next.
  const passed = grants.milestones.filter((at) => at <= grants.reviews).at(-1) ?? 0;
  const percent = grants.next === null ? 100 : Math.round(((grants.reviews - passed) / (grants.next - passed)) * 100);

  return (
    <Card>
      <CardHeader title="Your food grants" icon="payment" />
      <div className="flex flex-col gap-3">
        <p className="hc-caption text-sm">A $20 food grant unlocks at each milestone below. You still buy it with your Ore.</p>
        <div className="flex flex-wrap gap-2">
          {grants.milestones.map((at, i) => {
            const bought = i < grants.claimed;
            const reached = grants.reviews >= at;
            return (
              <Badge key={at} tone={bought ? "neutral" : reached ? "success" : "warning"}>
                {at} reviews: {bought ? "bought" : reached ? "ready" : `${at - grants.reviews} to go`}
              </Badge>
            );
          })}
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-[var(--sunken)] shadow-[inset_0_0_0_1px_var(--border-strong)]"
          role="progressbar"
          aria-label="Progress to your next food grant"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full rounded-full bg-[var(--accent-mark)]" style={{ width: `${percent}%` }} />
        </div>
        <p className="text-sm font-bold">
          {grants.reviews} {grants.reviews === 1 ? "review" : "reviews"}
          {grants.next === null ? ", every milestone reached." : `, ${grants.next - grants.reviews} to go for the next grant (at ${grants.next}).`}
        </p>
        {grants.available > 0 && item ? (
          <div className="flex flex-wrap items-center gap-3">
            <ButtonLink href={`${site}/dashboard/shop/${REVIEWER_GRANT.id}`} external>
              Buy a food grant ({item.baseOre} Ore)
            </ButtonLink>
            <span className="hc-caption text-sm">{grants.available} ready to buy.</span>
          </div>
        ) : (
          grants.available > 0 && <p className="hc-caption text-sm">The grant is not on sale in the shop yet.</p>
        )}
      </div>
    </Card>
  );
}
