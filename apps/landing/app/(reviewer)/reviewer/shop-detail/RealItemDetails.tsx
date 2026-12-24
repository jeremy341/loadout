import { listStaffCatalogue, LINK_MAX, PRICE_MAX, type StaffCatalogueItem } from "@/lib/platform/shop-admin-data";
import { ShopFlash } from "../shop/RealShop";
import { config } from "@/reviewer-dash/app/_generated/config";
import { ActionButton, Badge, Card, Details, EmptyState, Field, FilterBar, Input, PageHeader, Pagination, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { ItemFields, SilentBox } from "../shop/ItemFields";
import { editItem, removeItem, setItemPricing } from "../shop/real-actions";

const PER = 10;
const OK_MESSAGE: Record<string, string> = { priced: "Price saved.", edited: "Item saved.", deleted: "Item deleted. Its orders are kept." };

function PricingCard({ item, kinds }: { item: StaffCatalogueItem; kinds: string[] }) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="hc-heading text-base [overflow-wrap:anywhere]">{item.name}</h2>
        <Badge outline>{item.kind}</Badge>
        {!item.shown && <Badge tone="warning">Hidden</Badge>}
        {item.priceSetAt && <Badge tone="info">Price set by hand on {formatDate(item.priceSetAt.toISOString())}</Badge>}
        {item.reservedFor && <Badge tone="info">Only for {item.reservedFor}</Badge>}
        {item.delivery === "digital" && <Badge outline>Link or code</Badge>}
      </div>
      <form action={setItemPricing} className="hc-align-fields mt-4 grid gap-3 sm:grid-cols-[8rem_1fr_1fr_auto] sm:items-end">
        <input type="hidden" name="id" value={item.id} />
        <Field label="Base price (Ore)" hint={`About $${(item.baseOre * config.economy.oreValueUsd).toFixed(2)} budget`}>
          <Input name="price" type="number" min={0} max={PRICE_MAX} step={1} defaultValue={item.baseOre} required />
        </Field>
        <Field label="Price source link">
          <Input name="source" type="url" maxLength={LINK_MAX} defaultValue={item.priceSourceUrl} placeholder="https://..." />
        </Field>
        <Field label="Alternate link">
          <Input name="alt_source" type="url" maxLength={LINK_MAX} defaultValue={item.altSourceUrl} placeholder="https://..." />
        </Field>
        <ActionButton variant="outline" pendingLabel="Saving...">Save</ActionButton>
        {item.reservedFor ? null : <div className="sm:col-span-4"><SilentBox /></div>}
      </form>
      <Details summary="Edit item">
        <form action={editItem} className="flex flex-col gap-4">
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="price" value={item.baseOre} />
          <ItemFields values={item} kinds={kinds} listId={`sp-kinds-${item.id}`} />
          {item.reservedFor ? null : <SilentBox />}
          <div>
            <ActionButton pendingLabel="Saving...">Save item</ActionButton>
          </div>
        </form>
      </Details>
      <Details summary="Delete item">
        <form action={removeItem} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={item.id} />
          <p className="hc-caption text-sm">It leaves the shop and every wishlist for good. Orders already placed keep it.</p>
          {item.reservedFor ? null : <SilentBox />}
          <div>
            <ActionButton variant="danger" icon="delete" pendingLabel="Deleting..." confirm={`Delete "${item.name}" from the shop?`}>Delete</ActionButton>
          </div>
        </form>
      </Details>
    </Card>
  );
}

function pageOf(raw: string | undefined, pages: number): number {
  return Math.min(Math.max(parseInt(raw ?? "1", 10) || 1, 1), pages);
}

// Item details for the real catalogue: each item's one base Ore price and the links it was priced from, saved to the database.
// A price changed here is kept when the shop seed runs again.
export async function RealItemDetails({ q, page, ok, error }: { q?: string; page?: string; ok?: string; error?: string }) {
  const query = (q ?? "").trim().toLowerCase();
  const all = await listStaffCatalogue();
  const kinds = [...new Set(all.map((item) => item.kind))].sort();
  const items = all.filter((item) => item.name.toLowerCase().includes(query));
  const pages = Math.max(1, Math.ceil(items.length / PER));
  const cur = pageOf(page, pages);
  const qParam = q ? `&q=${encodeURIComponent(q)}` : "";
  return (
    <div className="sp-page flex flex-col gap-6">
      <PageHeader
        title="Item details"
        count={items.length}
        description="Every shop item's words, one base Ore price and where it came from, saved to the database. What you change here stays when the shop seed runs again."
      />
      <ShopFlash ok={OK_MESSAGE[ok ?? ""] ?? null} error={error} />
      <FilterBar q={q} placeholder="Search item names..." />
      {items.length === 0 && (
        <Card>
          <EmptyState title="No items" icon="bag">{query ? "Nothing matches that search." : "The shop is not seeded yet."}</EmptyState>
        </Card>
      )}
      {items.slice((cur - 1) * PER, cur * PER).map((item) => <PricingCard key={item.id} item={item} kinds={kinds} />)}
      {items.length > PER && <Pagination page={cur} totalPages={pages} hrefFor={(p) => `/shop-detail?page=${p}${qParam}`} />}
    </div>
  );
}
