import Link from "next/link";
import { Button } from "@/components/ui/Button";
import type { savedGoal } from "@/lib/platform/shop-goal";
import { hoursOfWork } from "@/lib/platform/shop";
import { ShopTile } from "./ShopCard";
import { Star } from "./ShopWishlist";
import "./shop.css";

export type ShopGoalData = Awaited<ReturnType<typeof savedGoal>>;

const ore = (value: number) => value.toLocaleString("en-GB");

// The first saved item and how far the builder's Ore gets, as one strip: the only torn sheet on the Shop page. The bar is solid for
// Ore that can be spent and striped for Ore still in review; the line under it says the same in words. With nothing saved, a slot.
export function ShopGoal({ goal, available, pending }: Readonly<{ goal: ShopGoalData; available: number; pending: number }>) {
  if (!goal) {
    return (
      <p className="pf-slot pf-shop-slot">
        <Star filled={false} />
        <span>No goal pinned. Press the star on an item to pin it here and see the hours left.</span>
      </p>
    );
  }
  const { item, price, percent, left, lock } = goal;
  const waiting = left > 0 ? Math.min(100 - percent, Math.max(0, (pending / Math.max(1, price.final)) * 100)) : 0;
  return (
    <section className="pf-shop-goal pf-paper" aria-labelledby="pf-shop-goal-title">
      <ShopTile item={item} />
      <div className="pf-shop-goal-text">
        <h2 id="pf-shop-goal-title" className="pf-shop-goal-label">Pinned goal</h2>
        <Link className="pf-shop-goal-name" href={`/dashboard/shop/${item.id}`}>{item.name}</Link>
      </div>
      <p className="pf-shop-goal-left">
        {left > 0 ? <><b>{hoursOfWork(left)} h</b> to go</> : <b>Enough Ore</b>}
      </p>
      <div className="pf-shop-goal-progress">
        <span className="pf-shop-bar" aria-hidden="true">
          <i style={{ width: `${percent}%` }} />
          {waiting > 0 ? <i data-waiting="true" style={{ width: `${waiting}%` }} /> : null}
        </span>
        <p>
          {ore(Math.min(available, price.final))} of {ore(price.final)} Ore
          {waiting > 0 ? `, ${ore(pending)} more in review` : null}
          {lock ? `. Needs ${lock.track} LV.${lock.level}` : null}
        </p>
      </div>
      {left > 0 ? <Button variant="primary" href="/dashboard/projects">Earn more Ore</Button> : <Button variant="primary" href={`/dashboard/shop/${item.id}`}>Open item</Button>}
    </section>
  );
}
