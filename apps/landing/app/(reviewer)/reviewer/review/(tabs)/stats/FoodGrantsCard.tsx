import { headers } from "next/headers";
import { siteBase } from "@/lib/platform/bot/outbox";
import { db } from "@/lib/platform/db";
import { REVIEWER_GRANT } from "@/lib/platform/food-grant";
import { foodGrantStatus } from "@/lib/platform/food-grant-data";
import { ButtonLink, Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";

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

  return (
    <Card>
      <CardHeader title="Your food grants" icon="payment" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <p className="font-bold">{grants.available > 0 ? `${grants.available} to buy` : "None to buy yet"}</p>
          <p className="hc-caption">
            {grants.reviews} {grants.reviews === 1 ? "review" : "reviews"}. {grants.next === null ? "Every milestone is reached." : `Next at ${grants.next}, ${grants.next - grants.reviews} to go.`} {grants.earned} earned, {grants.claimed} bought.
          </p>
          {grants.available > 0 && <p className="hc-caption">{item ? `Each costs ${item.baseOre} Ore.` : "The grant is not on sale in the shop yet."}</p>}
        </div>
        {grants.available > 0 && item && (
          <ButtonLink href={`${site}/dashboard/shop/${REVIEWER_GRANT.id}`} external>
            Buy
          </ButtonLink>
        )}
      </div>
    </Card>
  );
}
