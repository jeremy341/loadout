import "@/reviewer-dash/app/_ui/stacked-table.css";
import { listStaffCatalogue, STOCK_MAX, type StaffCatalogueItem } from "@/lib/platform/shop-admin-data";
import { DISCOUNT_CAP_PERCENT } from "@/lib/platform/shop";
import { saleEndField, saleEndText, salePercentAt, SALE_MAX_PERCENT, type ShopSale } from "@/lib/platform/shop-sale";
import { readShopSale } from "@/lib/platform/shop-sale-data";
import { ActionButton, Badge, Card, CardHeader, Checkbox, Details, EmptyState, Field, Flash, Input, PageHeader, Table } from "@/reviewer-dash/app/_ui/ui";
import { CsvImport } from "./CsvImport";
import { ItemFields, SilentBox } from "./ItemFields";
import { addItem, endSale, setItemStock, setSale, showShopItem } from "./real-actions";

const OK_MESSAGE: Record<string, string> = { added: "Item added.", shown: "Item shown in the shop.", hidden: "Item hidden from the shop.", stock: "Stock saved.", sale: "Sale saved.", "sale-ended": "Sale ended." };

function AddItemCard({ kinds, open }: { kinds: string[]; open: boolean }) {
  return (
    <Card className="sp-add">
      <Details summary="Add an item" open={open}>
        <form action={addItem} className="flex flex-col gap-4">
          <ItemFields kinds={kinds} listId="sp-kinds-new" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Base price (Ore)">
              <Input name="price" type="number" min={0} step={1} required />
            </Field>
            <Field label="Units left" hint="Blank uses the usual number.">
              <Input name="stock" type="number" min={0} max={STOCK_MAX} step={1} />
            </Field>
            <Field label="Only for one builder" hint="Their handle. One unit, bought once, never posted.">
              <Input name="handle" maxLength={40} placeholder="Blank for everyone" />
            </Field>
          </div>
          <Checkbox name="hidden" value="1" label="Add it hidden" />
          <SilentBox />
          <div>
            <ActionButton pendingLabel="Adding...">Add item</ActionButton>
          </div>
        </form>
      </Details>
      <Details summary="Upload from CSV">
        <CsvImport />
      </Details>
    </Card>
  );
}

// What the sale card says first: the sale running, or that none is.
function saleStatus(sale: ShopSale | null, running: number): string {
  if (running > 0) return `${running}% off every item, ${saleEndText(sale?.endsAt ?? null)}.`;
  return sale ? "The last sale has ended. No sale is running." : "No sale is running.";
}

// The shop-wide sale: a percent off every item for every builder, added to their own discount and capped at DISCOUNT_CAP_PERCENT in
// all, with an optional end in UTC. Saving changes the price of every order placed after it; orders already placed keep theirs.
function SaleCard({ sale, now }: { sale: ShopSale | null; now: Date }) {
  const running = salePercentAt(sale, now);
  const form = running > 0 ? { percent: running, ends: saleEndField(sale?.endsAt ?? null), save: "Save sale" } : { percent: undefined, ends: "", save: "Start sale" };
  return (
    <Card>
      <CardHeader title="Shop-wide sale" icon="bag" />
      <p className="hc-caption mb-3 text-sm" role="status">
        {saleStatus(sale, running)} A sale adds to each builder&apos;s own discount, up to {DISCOUNT_CAP_PERCENT}% off in all, and shows on the shop and in the Budget. With no end, it runs until you end it.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <form action={setSale} className="flex flex-wrap items-end gap-3">
          <Field label="Percent off">
            <Input name="percent" type="number" min={1} max={SALE_MAX_PERCENT} step={1} required defaultValue={form.percent} className="w-28" />
          </Field>
          <Field label="Ends (UTC), optional">
            <Input name="endsAt" type="datetime-local" defaultValue={form.ends} />
          </Field>
          <ActionButton size="sm" pendingLabel="Saving...">{form.save}</ActionButton>
        </form>
        {sale ? <EndSaleForm ended={running === 0} /> : null}
      </div>
    </Card>
  );
}

function EndSaleForm({ ended }: { ended: boolean }) {
  return (
    <form action={endSale}>
      <ActionButton variant="outline" size="sm" pendingLabel="Ending..." confirm={ended ? undefined : "End the shop-wide sale now?"}>{ended ? "Clear" : "End sale now"}</ActionButton>
    </form>
  );
}

function StockForm({ item, option, units }: { item: StaffCatalogueItem; option: string; units: number }) {
  const label = option ? `Units left of ${item.name}, ${option}` : `Units left of ${item.name}`;
  return (
    <form action={setItemStock} className="flex items-center gap-2">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="option" value={option} />
      {/* The number this form showed. The save is refused if the stock has moved since. */}
      <input type="hidden" name="seen" value={units} />
      {option && <span className="hc-caption text-xs">{option}</span>}
      <Input name="stock" type="number" min={0} max={STOCK_MAX} step={1} defaultValue={units} aria-label={label} className="w-24" />
      <ActionButton variant="ghost" size="sm" pendingLabel="Saving...">Save</ActionButton>
    </form>
  );
}

function ItemRow({ item }: { item: StaffCatalogueItem }) {
  return (
    <tr className="align-top">
      <td className="min-w-48" data-wide>
        <span className="font-bold">{item.name}</span>
        <span className="mt-1 flex flex-wrap gap-1">
          <Badge outline>{item.kind}</Badge>
          {item.limited && <Badge tone="warning">Limited</Badge>}
          {!item.shown && <Badge tone="warning">Hidden</Badge>}
          {item.reservedFor && <Badge tone="info">Only for {item.reservedFor}</Badge>}
          {item.delivery === "digital" && <Badge outline>Link or code</Badge>}
        </span>
        <a href={`/shop-detail?q=${encodeURIComponent(item.name)}`} className="hc-link mt-1 inline-block text-sm">
          Edit<span className="sr-only"> {item.name}</span>
        </a>
      </td>
      <td className="whitespace-nowrap" data-label="Price">{item.baseOre.toLocaleString("en-GB")} Ore</td>
      <td data-label="Units left">
        {item.stock.length === 0 ? (
          <span className="hc-caption text-sm">No stock row: run the shop seed.</span>
        ) : (
          <div className="flex flex-col gap-1">{item.stock.map((row) => <StockForm key={`${row.option}:${row.units}`} item={item} option={row.option} units={row.units} />)}</div>
        )}
      </td>
      <td data-end><ShowForm item={item} /></td>
    </tr>
  );
}

function ShowForm({ item }: { item: StaffCatalogueItem }) {
  return (
    <form action={showShopItem} className="flex flex-col items-start gap-2">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="shown" value={item.shown ? "0" : "1"} />
      {item.reservedFor ? null : <Checkbox name="silent" value="1" label="Silently" />}
      <ActionButton variant="outline" size="sm" icon={item.shown ? "private" : "view"} pendingLabel={item.shown ? "Hiding..." : "Showing..."}>
        {item.shown ? "Hide" : "Show"}
      </ActionButton>
    </form>
  );
}

export function ShopFlash({ ok, error }: { ok: string | null; error?: string }) {
  if (!error && !ok) return null;
  return (
    <div role={error ? "alert" : "status"}>
      <Flash error={error ?? null} ok={ok} />
    </div>
  );
}

// The real catalogue, for owners: every seeded item with its price, stock and whether participants see it. Names, descriptions and
// photos come from the catalogue file through the seed; the price is changed on Item details.
export async function RealShop({ ok, error }: { ok?: string; error?: string }) {
  const [items, sale] = await Promise.all([listStaffCatalogue(), readShopSale()]);
  return (
    <div className="sp-page flex flex-col gap-6">
      <PageHeader
        title="Shop"
        description="The shop participants see. Add items, run a shop-wide sale, hide an item or set its units left here; edit or delete one on Item details. Photos come from the catalogue file, so an item added here shows a plain sprite."
      />
      <ShopFlash ok={OK_MESSAGE[ok ?? ""] ?? null} error={error} />
      <SaleCard sale={sale} now={new Date()} />
      <AddItemCard kinds={[...new Set(items.map((item) => item.kind))].sort()} open={Boolean(error)} />
      <Card padding="flush">
        <CardHeader title="Catalogue" icon="bag" count={items.length} />
        {items.length === 0 ? (
          <EmptyState title="The shop is not seeded yet" icon="bag">Run the shop seed to add the catalogue to the database.</EmptyState>
        ) : (
          <div className="stk">
            <Table headers={["Item", "Price", "Units left", "Shown"]}>
              {items.map((item) => <ItemRow key={item.id} item={item} />)}
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
