import { CLOSE_SHARE, type WishlistStats } from "@/lib/platform/program-wishlist-stats";
import { MIN_GROUP } from "@/lib/platform/program-stats";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList } from "../charts";
import type { Section } from "./Blank";

const count = (n: number | null) => (n === null ? `<${MIN_GROUP}` : String(n));

export const wishlistSection = ({ rows, hidden }: WishlistStats): Section => ({
  name: "Wishlist demand",
  empty: rows.length === 0,
  withheld: hidden,
  card: (
    <Card>
      <CardHeader title="Wishlist demand" action={<span className="hc-caption">Now: saved, against orders to date</span>} />
      <div className={rows.length > 6 ? "ps-scroll" : undefined}>
        <BarList
          caption="Wishlist saves, orders and savers who can afford each item"
          bars={rows.map((row) => ({
            name: row.name,
            value: row.saved,
            fill: row.now ?? 0,
            color: "var(--ps-signups)",
            label: `${row.saved} saved · ${count(row.orders)} ordered`,
            tip: {
              title: row.name,
              value: `Saved by ${row.saved}`,
              rows: [
                { label: "Orders to date", value: count(row.orders) },
                { label: "Can afford now", value: count(row.now) },
                { label: "Close", value: count(row.close) },
              ],
            },
          }))}
        />
      </div>
      <p className="hc-caption ps-note">
        Solid: savers whose Ore covers it now (not drawn under {MIN_GROUP}). Close: {CLOSE_SHARE * 100}% of the price or more (provisional).
        {hidden && " Items saved by too few are not shown."}
      </p>
    </Card>
  ),
});
