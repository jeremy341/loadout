import type { CSSProperties } from "react";
import Link from "next/link";
import type { savedGoal } from "@/lib/platform/shop-goal";
import { hoursOfWork } from "@/lib/platform/shop";
import { OrePrice, ShopPhoto } from "./ShopCard";

const BLOCKS = 20;

// The first saved item and how far the builder's spendable Ore gets, above the Shop's filters. With nothing saved, one line.
export function ShopGoal({ goal, pending }: Readonly<{ goal: Awaited<ReturnType<typeof savedGoal>>; pending: number }>) {
  if (!goal) return <p className="pf-shop-goal-none">Save an item to your wishlist and it becomes your goal here.</p>;
  const { item, price, percent, left, lock } = goal;
  const filled = (percent / 100) * BLOCKS;
  return (
    <section className="pf-shop-goal pf-paper" aria-labelledby="pf-shop-goal-title">
      <ShopPhoto item={item} />
      <div className="pf-shop-goal-text">
        <h2 id="pf-shop-goal-title" className="pf-z-heading">Your goal</h2>
        <Link className="pf-shop-goal-name" href={`/dashboard/shop/${item.id}`}>{item.name}</Link>
        <p>
          {left === 0 ? "You have enough Ore." : `${left.toLocaleString("en-GB")} Ore to go, about ${hoursOfWork(left)} approved hours.`}
          {left > 0 && pending > 0 ? ` ${pending.toLocaleString("en-GB")} Ore is pending review.` : null}
          {lock ? ` Needs ${lock.track} LV.${lock.level}.` : null}
        </p>
        <span className="pf-shop-goal-meter" aria-hidden="true">
          {Array.from({ length: BLOCKS }, (_, index) => (
            <i key={index} style={{ "--fill": `${Math.round(Math.min(1, Math.max(0, filled - index)) * 100)}%` } as CSSProperties} />
          ))}
        </span>
      </div>
      <OrePrice base={price.base} final={price.final} large />
    </section>
  );
}
