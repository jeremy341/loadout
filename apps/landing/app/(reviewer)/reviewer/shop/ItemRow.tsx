// One item on the staff Shop page: a compact line that opens to everything that can be done with it. Each form is keyed by the
// values it was drawn with, so it is redrawn when they change and the "what it was" it sends is always what the owner saw.
import { LINK_MAX, PRICE_MAX, STOCK_MAX, type StaffCatalogueItem } from "@/lib/platform/shop-admin-data";
import { config } from "@/reviewer-dash/app/_generated/config";
import { Badge, Details, Field, Input, Checkbox, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { ItemFields, SilentBox } from "./ItemFields";
import { KeepForm } from "./KeepForm";
import { unitsLeft } from "./catalogue-view";
import { editItem, removeItem, setItemPricing, setItemStock, showShopItem } from "./real-actions";

function StockForm({ item, option, units }: { item: StaffCatalogueItem; option: string; units: number }) {
  return (
    <KeepForm action={setItemStock} submit="Save stock" pending="Saving..." variant="outline" size="sm" className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="option" value={option} />
      <input type="hidden" name="was_stock" value={units} />
      <Field label={option ? `Units left, ${option}` : "Units left"}>
        <Input name="stock" type="number" min={0} max={STOCK_MAX} step={1} required defaultValue={units} className="w-28" />
      </Field>
    </KeepForm>
  );
}

function PriceForm({ item }: { item: StaffCatalogueItem }) {
  return (
    <KeepForm key={`${item.baseOre}|${item.priceSourceUrl}|${item.altSourceUrl}`} action={setItemPricing} submit="Save price" pending="Saving..." size="sm">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="was_price" value={item.baseOre} />
      <input type="hidden" name="was_source" value={item.priceSourceUrl} />
      <input type="hidden" name="was_alt" value={item.altSourceUrl} />
      <div className="hc-align-fields grid gap-3 sm:grid-cols-[9rem_1fr_1fr]">
        <Field label="Base price (Ore)" hint={`About $${(item.baseOre * config.economy.oreValueUsd).toFixed(2)} budget`}>
          <Input name="price" type="number" min={0} max={PRICE_MAX} step={1} defaultValue={item.baseOre} required />
        </Field>
        <Field label="Price source link">
          <Input name="source" type="url" maxLength={LINK_MAX} defaultValue={item.priceSourceUrl} placeholder="https://..." />
        </Field>
        <Field label="Alternate link">
          <Input name="alt_source" type="url" maxLength={LINK_MAX} defaultValue={item.altSourceUrl} placeholder="https://..." />
        </Field>
      </div>
      {item.reservedFor ? null : <SilentBox />}
      {item.priceSetAt ? <p className="hc-caption text-xs">Price set by hand on {formatDate(item.priceSetAt.toISOString())}.</p> : null}
    </KeepForm>
  );
}

function ShowForm({ item }: { item: StaffCatalogueItem }) {
  return (
    <KeepForm action={showShopItem} submit={item.shown ? "Hide" : "Show"} pending={item.shown ? "Hiding..." : "Showing..."} icon={item.shown ? "private" : "view"} variant="outline" size="sm" className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="shown" value={item.shown ? "0" : "1"} />
      {item.reservedFor ? null : <Checkbox name="silent" value="1" label="Silently" />}
    </KeepForm>
  );
}

function EditForms({ item, kinds }: { item: StaffCatalogueItem; kinds: string[] }) {
  const drawn = JSON.stringify([item.name, item.kind, item.blurb, item.tracks, item.delivery, item.limited]);
  return (
    <>
      <Details summary="Edit item">
        <KeepForm key={drawn} action={editItem} submit="Save item" pending="Saving..." className="flex flex-col gap-4">
          <input type="hidden" name="id" value={item.id} />
          <ItemFields values={item} kinds={kinds} listId={`sp-kinds-${item.id}`} />
          {item.reservedFor ? null : <SilentBox />}
        </KeepForm>
      </Details>
      <Details summary="Delete item">
        <KeepForm action={removeItem} submit="Delete" pending="Deleting..." icon="delete" variant="danger" size="sm" confirm={`Delete "${item.name}" from the shop?`}>
          <input type="hidden" name="id" value={item.id} />
          <p className="hc-caption text-sm">It leaves the shop and every wishlist for good. Orders already placed keep it.</p>
          {item.reservedFor ? null : <SilentBox />}
        </KeepForm>
      </Details>
    </>
  );
}

export function ItemRow({ item, kinds }: { item: StaffCatalogueItem; kinds: string[] }) {
  return (
    <li>
      <details className="hc-details sp-row">
        <summary>
          <span className="sp-row-line">
            <span className="sp-row-name">
              <span className="font-bold">{item.name}</span>
              <Badge outline>{item.kind}</Badge>
              {item.limited && <Badge tone="warning">Limited</Badge>}
              {!item.shown && <Badge tone="warning">Hidden</Badge>}
              {item.reservedFor && <Badge tone="info">Only for {item.reservedFor}</Badge>}
              {item.delivery === "digital" && <Badge outline>Link or code</Badge>}
            </span>
            <span className="sp-row-figure">{item.baseOre.toLocaleString("en-GB")} Ore</span>
            <span className="sp-row-figure">{item.stock.length === 0 ? "No stock row" : `${unitsLeft(item)} left`}</span>
          </span>
        </summary>
        <div className="sp-row-body">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-4">
              {item.stock.length === 0 ? (
                <p className="hc-caption text-sm">No stock row yet, so it cannot be counted. The shop seed adds one.</p>
              ) : (
                item.stock.map((row) => <StockForm key={`${row.option}|${row.units}`} item={item} option={row.option} units={row.units} />)
              )}
            </div>
            <ShowForm item={item} />
          </div>
          <PriceForm item={item} />
          <EditForms item={item} kinds={kinds} />
          <p className="hc-caption text-xs">SKU {item.id}</p>
        </div>
      </details>
    </li>
  );
}
