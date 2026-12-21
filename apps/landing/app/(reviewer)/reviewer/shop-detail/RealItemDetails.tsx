import { listStaffCatalogue, LINK_MAX, PRICE_MAX } from "@/lib/platform/shop-admin-data";
import { config } from "@/reviewer-dash/app/_generated/config";
import { ActionButton, Badge, ButtonLink, Card, EmptyState, Field, FilterBar, Flash, Input, PageHeader, Pagination, formatDate } from "@/reviewer-dash/app/_ui/ui";
import { setItemPricing } from "../shop/real-actions";

const PER = 10;

// Item details for the real catalogue: each item's one base Ore price and the links it was priced from, saved to the database.
// A price changed here is kept when the shop seed runs again.
export async function RealItemDetails({ q, page, ok, error }: { q?: string; page?: string; ok?: string; error?: string }) {
  const query = (q ?? "").trim().toLowerCase();
  const all = await listStaffCatalogue();
  const items = query ? all.filter((item) => item.name.toLowerCase().includes(query)) : all;
  const pages = Math.max(1, Math.ceil(items.length / PER));
  const cur = Math.min(Math.max(parseInt(page ?? "1", 10) || 1, 1), pages);
  const shown = items.slice((cur - 1) * PER, cur * PER);
  const qParam = q ? `&q=${encodeURIComponent(q)}` : "";
  return (
    <div className="sp-page flex flex-col gap-6">
      <PageHeader
        title="Item details"
        count={items.length}
        description="Every shop item's one base Ore price and where it came from, saved to the database. A price changed here stays when the shop seed runs again."
        actions={<ButtonLink href="/shop" variant="outline" size="sm" icon="view-back">Shop</ButtonLink>}
      />
      {(error || ok) && (
        <div role={error ? "alert" : "status"}>
          <Flash error={error ?? null} ok={ok === "priced" ? "Price saved." : null} />
        </div>
      )}
      <FilterBar q={q} placeholder="Search item names..." />
      {shown.length === 0 && (
        <Card>
          <EmptyState title="No items" icon="bag">{query ? "Nothing matches that search." : "The shop is not seeded yet."}</EmptyState>
        </Card>
      )}
      {shown.map((item) => (
        <Card key={item.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="hc-heading text-base [overflow-wrap:anywhere]">{item.name}</h2>
            <Badge outline>{item.kind}</Badge>
            {!item.shown && <Badge tone="warning">Hidden</Badge>}
            {item.priceSetAt && <Badge tone="info">Price set by hand on {formatDate(item.priceSetAt.toISOString())}</Badge>}
          </div>
          <form action={setItemPricing} className="mt-4 grid gap-3 sm:grid-cols-[8rem_1fr_1fr_auto] sm:items-end">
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
          </form>
        </Card>
      ))}
      {items.length > PER && <Pagination page={cur} totalPages={pages} hrefFor={(p) => `/shop-detail?page=${p}${qParam}`} />}
    </div>
  );
}
