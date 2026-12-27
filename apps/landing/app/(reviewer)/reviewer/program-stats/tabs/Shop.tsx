import { loadChartMarks } from "@/lib/platform/program-markers";
import { loadRequisitionStats, loadShopExtraStats, LOW_STOCK, STUCK_DAYS } from "@/lib/platform/program-people-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { loadWishlistStats } from "@/lib/platform/program-wishlist-stats";
import { loadTrackStats, MIN_GROUP, type Group } from "@/lib/platform/program-track-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart } from "../charts";
import { chartMarkers } from "../charts/markers";
import { beforeWords, dayLabel, plural, shareOf, trackColor, versus, windowWords } from "../charts/tips";
import { Grid, MarkerNote, Missing, NoData, type Section } from "./Blank";
import { wishlistSection } from "./Wishlist";

const PURPLE = "var(--ps-signups)";
const HUES = ["var(--ps-tools)", "var(--ps-systems)", "var(--ps-compute)", "var(--ps-hardware)", PURPLE, "var(--ps-other)"];

const day = (date: Date) => dayLabel(date.toISOString().slice(0, 10));
const span = ({ from, to }: { from: Date; to: Date }) => {
  const last = new Date(to.getTime() - 86_400_000);
  return last > from ? `${day(from)} to ${day(last)}` : day(from);
};
const duration = (hours: number) => (hours < 48 ? `${hours}h` : `${Math.round(hours / 2.4) / 10}d`);

type Ranked = { name: string; value: number; rows: { label: string; value: string }[] };

// A ranked list of bars. A scrolling box clips tooltips, so only a long list gets one.
function Ranking({ title, note, unit, hidden, data, color = PURPLE, range }: { title: string; note?: string; unit: string; hidden: boolean; data: Ranked[]; color?: string; range: string }) {
  const total = data.reduce((n, row) => n + row.value, 0);
  return (
    <Card>
      <CardHeader title={title} action={note && <span className="hc-caption">{note}</span>} />
      <div className={data.length > 6 ? "ps-scroll" : undefined}>
        <BarList
          key={range}
          caption={title}
          bars={data.map((row) => ({
            name: row.name,
            value: row.value,
            color,
            tip: { title: row.name, value: plural(row.value, unit), share: shareOf(row.value, total, "shown"), rows: row.rows },
          }))}
        />
      </div>
      {hidden && <p className="hc-caption ps-note">Small groups are not shown.</p>}
    </Card>
  );
}

const ranking = (name: string, props: Parameters<typeof Ranking>[0]): Section => ({ name, empty: props.data.length === 0, withheld: props.hidden, card: <Ranking {...props} /> });

const ordered = (rows: readonly Group[]): Ranked[] => rows.map((row) => ({ name: row.name, value: row.units, rows: [{ label: "Orders", value: String(row.orders) }] }));

export default async function Shop({ range }: { range: StatRange }) {
  const { days, end, clock } = range;
  const [shop, groups, req, wishlist, marks] = await Promise.all([loadShopExtraStats(days, end, clock), loadTrackStats(days, end), loadRequisitionStats(days, end), loadWishlistStats(clock), loadChartMarks(range.from, range.to, range.clock)]);
  const markers = chartMarkers(shop.series, marks);
  const demand = wishlistSection(wishlist);
  const before = beforeWords(days);
  const key = `${range.from}:${range.to}`;
  // What is held is counted at the end of the window, which is now unless the range ended earlier.
  const held = end < clock ? `Held by builders at the end of ${dayLabel(range.to)}` : "Held by builders now";
  const change = (by: number | null, unit = "") => versus(by, before, unit);
  const labels = shop.series.map((p) => day(p.from));
  const stuck = shop.stuck.placed + shop.stuck.packed;
  const oreMoved = shop.series.some((p) => p.given || p.spent || p.outstanding);
  const categories = shop.categories.rows;
  const units = categories.reduce((n, row) => n + row.units, 0);
  const saved = (rows: typeof req.items.rows): Ranked[] => rows.map((row) => ({ name: row.name, value: row.uses, rows: [{ label: "Ore saved", value: String(row.saved) }] }));
  const stages = [
    { name: "To ship", hours: shop.times.toShip, by: shop.timesChange.toShip },
    { name: "To deliver", hours: shop.times.toDeliver, by: shop.timesChange.toDeliver },
  ];

  const timed = stages.filter((s) => s.hours !== null);
  const unused = req.holdings.total?.unused ?? null;
  const usedCard: Section = {
    name: "Requisitions used of earned",
    empty: req.holdings.tracks.every((row) => row.values?.earned === 0 && row.values.used === 0),
    card: (
      <Card>
        <CardHeader title="Used of earned" action={<span className="hc-caption">All time, to now</span>} />
        <BarList
          key={key}
          caption="Requisitions used of those earned, by track"
          bars={req.holdings.tracks.map(({ track, values }) => ({
            name: track,
            value: values?.earned ?? 0,
            fill: values?.used ?? 0,
            color: trackColor(track),
            label: values ? `${values.used}/${values.earned}` : `<${MIN_GROUP}`,
            tip: {
              title: track,
              value: values ? `${values.used} of ${values.earned} used` : `Fewer than ${MIN_GROUP} builders`,
              rows: values ? [{ label: "Unused", value: String(values.unused) }] : undefined,
            },
          }))}
        />
      </Card>
    ),
  };
  const stuckCard: Section = {
    name: "Stuck orders",
    empty: stuck === 0,
    card: (
      <Card>
        <CardHeader title="Stuck orders" action={<span className="hc-caption">Now: unshipped over {STUCK_DAYS} days</span>} />
        <BarList
          key={key}
          caption="Stuck orders by status"
          bars={[
            { name: "Placed", count: shop.stuck.placed },
            { name: "Ordered", count: shop.stuck.packed },
          ].map((s) => ({ name: s.name, value: s.count, color: "var(--ps-systems)", tip: { title: s.name, value: plural(s.count, "order"), share: shareOf(s.count, stuck, "stuck orders") } }))}
        />
      </Card>
    ),
  };
  const lowCard: Section = {
    name: "Low stock",
    empty: shop.lowStock.length === 0,
    card: (
      <Card>
        <CardHeader title="Low stock" action={<span className="hc-caption">Now: {LOW_STOCK} or fewer</span>} />
        <div className={shop.lowStock.length > 6 ? "ps-scroll" : undefined}>
          <BarList
            key={key}
            caption="Items low on stock"
            bars={shop.lowStock.map((row) => ({
              name: row.name,
              value: row.stock,
              color: "var(--ps-hardware)",
              tip: { title: row.name, value: row.stock === 0 ? "Sold out" : `${row.stock} left` },
            }))}
          />
        </div>
      </Card>
    ),
  };

  if (shop.orders === 0 && shop.given === 0 && shop.spent === 0 && req.uses === 0 && timed.length === 0) {
    return (
      <>
        <NoData range={range} tab="shop" line="Orders, Ore and Requisitions appear once builders use the shop." />
        {(shop.outstanding !== 0 || !!unused) && (
          <>
            <h2 className="hc-eyebrow">As it stands now</h2>
            <StatTiles label="As it stands now">
              {shop.outstanding !== 0 && <StatTile label="Ore outstanding" value={shop.outstanding} hint={held} />}
              {!!unused && <StatTile label="Unused Requisitions" value={unused} hint={`of ${req.holdings.total!.earned} earned, all time to now`} />}
            </StatTiles>
          </>
        )}
        <Grid className="ps-three" sections={[usedCard, stuckCard, lowCard, demand].filter((section) => !section.empty)} />
      </>
    );
  }

  const top: Section[] = [
    {
      name: "Orders",
      empty: shop.orders === 0,
      card: (
        <Card>
          <CardHeader title="Orders" />
          <div className="ps-solo">
            <TrendChart
              key={key}
              caption="Orders over time"
              markers={markers}
              labels={labels}
              filled
              height={136}
              series={[{ name: "Orders", color: PURPLE, values: shop.series.map((p) => p.orders) }]}
              tips={shop.series.map((p) => ({ title: span(p), value: plural(p.orders, "order"), share: shareOf(p.orders, shop.orders, windowWords(days)), rows: [{ label: "Ore spent", value: String(p.spent) }] }))}
            />
          </div>
        </Card>
      ),
    },
    {
      name: "Ore",
      empty: !oreMoved,
      card: (
        <Card>
          <CardHeader title="Ore" />
          <TrendChart
            key={key}
            caption="Ore given, spent and outstanding over time"
            markers={markers}
            labels={labels}
            height={136}
            series={[
              { name: "Given", color: "var(--ps-compute)", values: shop.series.map((p) => Math.max(0, p.given)) },
              { name: "Spent", color: "var(--ps-systems)", values: shop.series.map((p) => Math.max(0, p.spent)) },
              { name: "Outstanding", color: "var(--ps-tools)", values: shop.series.map((p) => Math.max(0, p.outstanding)) },
            ]}
            tips={shop.series.map((p) => ({
              title: span(p),
              value: `${p.outstanding} Ore held`,
              rows: [
                { label: "Given", value: String(p.given), color: "var(--ps-compute)" },
                { label: "Spent", value: String(p.spent), color: "var(--ps-systems)" },
              ],
            }))}
          />
        </Card>
      ),
    },
  ];
  const ranked: Section[] = [
    ranking("Most ordered", { range: key, title: "Most ordered", unit: "unit", hidden: groups.items.hidden, data: ordered(groups.items.rows) }),
    {
      name: "Categories",
      empty: categories.length === 0,
      withheld: shop.categories.hidden,
      card: (
        <Card>
          <CardHeader title="Categories" />
          <DonutChart
            key={key}
            caption="Units ordered by category"
            total={units}
            unit="units"
            slices={categories.map((row, i) => ({
              name: row.name,
              value: row.units,
              color: HUES[i % HUES.length]!,
              tip: { title: row.name, value: plural(row.units, "unit"), share: shareOf(row.units, units, "shown units"), rows: [{ label: "Orders", value: String(row.orders) }] },
            }))}
          />
        </Card>
      ),
    },
    ranking("Supplier", { range: key, title: "Supplier", note: "Where bought", unit: "unit", hidden: groups.suppliers.hidden, data: ordered(groups.suppliers.rows) }),
    ranking("Region", { range: key, title: "Region", unit: "unit", hidden: groups.regions.hidden, data: ordered(groups.regions.rows) }),
  ];
  const tracks: Section[] = groups.byTrack.map((group) => ranking(`${group.track} orders`, { range: key, title: group.track, unit: "unit", color: trackColor(group.track), hidden: false, data: ordered(group.items) }));
  const requisitions: Section[] = [
    ranking("Requisitions by item", { range: key, title: "Used on", note: "Items", unit: "use", hidden: req.items.hidden, data: saved(req.items.rows) }),
    ranking("Requisitions by category", { range: key, title: "Used on", note: "Categories", unit: "use", hidden: req.categories.hidden, data: saved(req.categories.rows) }),
    usedCard,
    {
      name: "Requisitions over time",
      empty: req.uses === 0,
      card: (
        <Card>
          <CardHeader title="Over time" />
          <TrendChart
            key={key}
            caption="Requisitions used over time"
            markers={chartMarkers(req.series, marks)}
            labels={req.series.map((p) => day(p.from))}
            filled
            height={136}
            series={[{ name: "Used", color: PURPLE, values: req.series.map((p) => p.uses) }]}
            tips={req.series.map((p) => ({ title: span(p), value: `${p.uses} used` }))}
          />
        </Card>
      ),
    },
  ];
  const fulfilment: Section[] = [
    {
      name: "Order stage times",
      empty: timed.length === 0,
      card: (
        <Card>
          <CardHeader title="Order stage times" action={<span className="hc-caption">Median</span>} />
          <BarList
            key={key}
            caption="Median time in each order stage"
            bars={timed.map((s) => ({
              name: s.name,
              value: s.hours!,
              color: PURPLE,
              label: duration(s.hours!),
              tip: { title: s.name === "To ship" ? "Placed to shipped" : "Shipped to delivered", value: duration(s.hours!), change: versus(s.by, before, "h") },
            }))}
          />
        </Card>
      ),
    },
    stuckCard,
    lowCard,
  ];

  return (
    <>
      <StatTiles>
        <StatTile label="Orders" value={shop.orders} hint={change(shop.ordersChange)} />
        <StatTile label="Ore spent" value={shop.spent} hint={change(shop.spentChange)} />
        <StatTile label="Ore given" value={shop.given} hint={change(shop.givenChange)} />
        <StatTile label="Ore outstanding" value={shop.outstanding} hint={held} />
      </StatTiles>

      <Grid className="ps-two" sections={top} />
      <Grid className="ps-two" sections={[demand]} />
      <Grid className="ps-four" sections={ranked} />
      <Grid className="ps-four" title="What each track orders" sections={tracks} />

      <h2 className="hc-eyebrow">Requisitions</h2>
      <StatTiles label="Requisition totals">
        <StatTile label="Used" value={req.uses} hint={change(req.usesChange)} />
        {req.saved !== null && <StatTile label="Ore saved" value={req.saved} hint={change(req.savedChange)} />}
        {req.orderShare !== null && <StatTile label="Orders using one" value={`${req.orderShare}%`} hint={change(req.orderShareChange, " pts")} />}
        {unused !== null && <StatTile label="Unused" value={unused} hint={`of ${req.holdings.total!.earned} earned, all time to now`} />}
      </StatTiles>
      <Grid className="ps-four" sections={requisitions} />

      <Grid className="ps-three" title="Fulfilment" sections={fulfilment} />
      <MarkerNote shown={markers.length > 0 && (shop.orders > 0 || oreMoved || req.uses > 0)} />
      <Missing sections={[...top, demand, ...ranked, ...tracks, ...requisitions, ...fulfilment]} />
    </>
  );
}
