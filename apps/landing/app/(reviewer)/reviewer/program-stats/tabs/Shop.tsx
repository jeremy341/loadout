import { loadRequisitionStats, loadShopExtraStats, LOW_STOCK, STUCK_DAYS } from "@/lib/platform/program-people-stats";
import type { StatRange } from "@/lib/platform/program-stats";
import { loadTrackStats, MIN_GROUP, type Group } from "@/lib/platform/program-track-stats";
import { StatTile, StatTiles } from "@/reviewer-dash/app/_components/StatTiles";
import { Card, CardHeader } from "@/reviewer-dash/app/_ui/ui";
import { BarList, DonutChart, TrendChart } from "../charts";
import { beforeWords, dayLabel, plural, shareOf, trackColor, versus, windowWords } from "../charts/tips";

const PURPLE = "var(--ps-signups)";
const HUES = ["var(--ps-tools)", "var(--ps-systems)", "var(--ps-compute)", "var(--ps-hardware)", PURPLE, "var(--ps-other)"];

const day = (date: Date) => dayLabel(date.toISOString().slice(0, 10));
const span = ({ from, to }: { from: Date; to: Date }) => {
  const last = new Date(to.getTime() - 86_400_000);
  return last > from ? `${day(from)} to ${day(last)}` : day(from);
};
const duration = (hours: number) => (hours < 48 ? `${hours}h` : `${Math.round(hours / 2.4) / 10}d`);

type Ranked = { name: string; value: number; rows: { label: string; value: string }[] };

// A ranked list of bars, or the one line saying why there is none. A scrolling box clips tooltips, so only a long list gets one.
function Ranking({ title, note, unit, hidden, data, color = PURPLE, range }: { title: string; note?: string; unit: string; hidden: boolean; data: Ranked[]; color?: string; range: string }) {
  const total = data.reduce((n, row) => n + row.value, 0);
  return (
    <Card>
      <CardHeader title={title} action={note && <span className="hc-caption">{note}</span>} />
      {data.length === 0 ? (
        <p className="hc-muted ps-empty">{hidden ? `Fewer than ${MIN_GROUP} builders, so not shown.` : "Nothing in this window."}</p>
      ) : (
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
      )}
      {hidden && data.length > 0 && <p className="hc-caption ps-note">Small groups are not shown.</p>}
    </Card>
  );
}

const ordered = (rows: readonly Group[]): Ranked[] => rows.map((row) => ({ name: row.name, value: row.units, rows: [{ label: "Orders", value: String(row.orders) }] }));

export default async function Shop({ range }: { range: StatRange }) {
  const { days, end, clock } = range;
  const [shop, groups, req] = await Promise.all([loadShopExtraStats(days, end, clock), loadTrackStats(days, end), loadRequisitionStats(days, end)]);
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

  return (
    <>
      <StatTiles>
        <StatTile label="Orders" value={shop.orders} hint={change(shop.ordersChange)} />
        <StatTile label="Ore spent" value={shop.spent} hint={change(shop.spentChange)} />
        <StatTile label="Ore given" value={shop.given} hint={change(shop.givenChange)} />
        <StatTile label="Ore outstanding" value={shop.outstanding} hint={held} />
      </StatTiles>

      <div className="ps-two">
        <Card>
          <CardHeader title="Orders" />
          {shop.orders === 0 ? (
            <p className="hc-muted ps-empty">No orders in this window.</p>
          ) : (
            <div className="ps-solo">
              <TrendChart
                key={key}
                caption="Orders over time"
                labels={labels}
                filled
                height={136}
                series={[{ name: "Orders", color: PURPLE, values: shop.series.map((p) => p.orders) }]}
                tips={shop.series.map((p) => ({ title: span(p), value: plural(p.orders, "order"), share: shareOf(p.orders, shop.orders, windowWords(days)), rows: [{ label: "Ore spent", value: String(p.spent) }] }))}
              />
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Ore" />
          {!oreMoved ? (
            <p className="hc-muted ps-empty">No Ore in the ledger yet.</p>
          ) : (
            <TrendChart
              key={key}
              caption="Ore given, spent and outstanding over time"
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
          )}
        </Card>
      </div>

      <div className="ps-four">
        <Ranking range={key} title="Most ordered" unit="unit" hidden={groups.items.hidden} data={ordered(groups.items.rows)} />
        <Card>
          <CardHeader title="Categories" />
          {categories.length === 0 ? (
            <p className="hc-muted ps-empty">{shop.categories.hidden ? `Fewer than ${MIN_GROUP} builders, so not shown.` : "No orders in this window."}</p>
          ) : (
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
          )}
        </Card>
        <Ranking range={key} title="Supplier" note="Where bought" unit="unit" hidden={groups.suppliers.hidden} data={ordered(groups.suppliers.rows)} />
        <Ranking range={key} title="Region" unit="unit" hidden={groups.regions.hidden} data={ordered(groups.regions.rows)} />
      </div>

      <h2 className="hc-eyebrow">What each track orders</h2>
      <div className="ps-four">
        {groups.byTrack.map((group) => (
          <Ranking key={group.track} range={key} title={group.track} unit="unit" color={trackColor(group.track)} hidden={false} data={ordered(group.items)} />
        ))}
      </div>

      <h2 className="hc-eyebrow">Requisitions</h2>
      <StatTiles label="Requisition totals">
        <StatTile label="Used" value={req.uses} hint={change(req.usesChange)} />
        <StatTile label="Ore saved" value={req.saved ?? "-"} hint={req.saved === null ? `Fewer than ${MIN_GROUP} builders` : change(req.savedChange)} />
        <StatTile label="Orders using one" value={req.orderShare === null ? "-" : `${req.orderShare}%`} hint={change(req.orderShareChange, " pts")} />
        <StatTile label="Unused" value={req.holdings.total?.unused ?? "-"} hint={req.holdings.total ? `of ${req.holdings.total.earned} earned, all time to now` : `Fewer than ${MIN_GROUP} builders`} />
      </StatTiles>
      <div className="ps-four">
        <Ranking range={key} title="Used on" note="Items" unit="use" hidden={req.items.hidden} data={saved(req.items.rows)} />
        <Ranking range={key} title="Used on" note="Categories" unit="use" hidden={req.categories.hidden} data={saved(req.categories.rows)} />
        <Card>
          <CardHeader title="Used of earned" action={<span className="hc-caption">All time, to now</span>} />
          {req.holdings.tracks.every((row) => row.values?.earned === 0 && row.values.used === 0) ? (
            <p className="hc-muted ps-empty">None earned yet.</p>
          ) : (
            <BarList
              key={key}
              caption="Requisitions used of those earned, by track"
              bars={req.holdings.tracks.map(({ track, values }) => ({
                name: track,
                value: values?.earned ?? 0,
                fill: values?.used ?? 0,
                color: trackColor(track),
                label: values ? `${values.used}/${values.earned}` : "-",
                tip: {
                  title: track,
                  value: values ? `${values.used} of ${values.earned} used` : `Fewer than ${MIN_GROUP} builders`,
                  rows: values ? [{ label: "Unused", value: String(values.unused) }] : undefined,
                },
              }))}
            />
          )}
        </Card>
        <Card>
          <CardHeader title="Over time" />
          {req.uses === 0 ? (
            <p className="hc-muted ps-empty">None used in this window.</p>
          ) : (
            <TrendChart
              key={key}
              caption="Requisitions used over time"
              labels={req.series.map((p) => day(p.from))}
              filled
              height={136}
              series={[{ name: "Used", color: PURPLE, values: req.series.map((p) => p.uses) }]}
              tips={req.series.map((p) => ({ title: span(p), value: `${p.uses} used` }))}
            />
          )}
        </Card>
      </div>

      <h2 className="hc-eyebrow">Fulfilment</h2>
      <div className="ps-three">
        <Card>
          <CardHeader title="Order stage times" action={<span className="hc-caption">Median</span>} />
          {stages.every((s) => s.hours === null) ? (
            <p className="hc-muted ps-empty">Too few shipped orders to show.</p>
          ) : (
            <BarList
              key={key}
              caption="Median time in each order stage"
              bars={stages.map((s) => ({
                name: s.name,
                value: s.hours ?? 0,
                color: PURPLE,
                label: s.hours === null ? "-" : duration(s.hours),
                tip: { title: s.name === "To ship" ? "Placed to shipped" : "Shipped to delivered", value: s.hours === null ? "Too few orders to show" : duration(s.hours), change: versus(s.by, before, "h") },
              }))}
            />
          )}
        </Card>
        <Card>
          <CardHeader title="Stuck orders" action={<span className="hc-caption">Now: unshipped over {STUCK_DAYS} days</span>} />
          {stuck === 0 ? (
            <p className="hc-muted ps-empty">No stuck orders.</p>
          ) : (
            <BarList
              key={key}
              caption="Stuck orders by status"
              bars={[
                { name: "Placed", count: shop.stuck.placed },
                { name: "Packed", count: shop.stuck.packed },
              ].map((s) => ({ name: s.name, value: s.count, color: "var(--ps-systems)", tip: { title: s.name, value: plural(s.count, "order"), share: shareOf(s.count, stuck, "stuck orders") } }))}
            />
          )}
        </Card>
        <Card>
          <CardHeader title="Low stock" action={<span className="hc-caption">Now: {LOW_STOCK} or fewer</span>} />
          {shop.lowStock.length === 0 ? (
            <p className="hc-muted ps-empty">Nothing is low.</p>
          ) : (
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
          )}
        </Card>
      </div>
    </>
  );
}
