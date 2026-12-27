import { listStaffCatalogue, STOCK_MAX } from "@/lib/platform/shop-admin-data";
import { DISCOUNT_CAP_PERCENT } from "@/lib/platform/shop";
import { saleEndField, saleEndText, salePercentAt, SALE_MAX_PERCENT, type ShopSale } from "@/lib/platform/shop-sale";
import { readShopSale } from "@/lib/platform/shop-sale-data";
import { Button, ButtonLink, Card, CardHeader, Checkbox, Details, EmptyState, Field, Input, NativeSelect, PageHeader, Pagination } from "@/reviewer-dash/app/_ui/ui";
import { catalogueHref, STATUS_FILTERS, STOCK_FILTERS, viewCatalogue, type CatalogueQuery } from "./catalogue-view";
import { CsvImport } from "./CsvImport";
import { ItemFields, SilentBox } from "./ItemFields";
import { ItemRow } from "./ItemRow";
import { KeepForm, ShopNotices } from "./KeepForm";
import { addItem, endSale, setSale } from "./real-actions";

function AddItemCard({ kinds }: { kinds: string[] }) {
  return (
    <Card className="sp-add">
      <Details summary="Add an item">
        <KeepForm action={addItem} submit="Add item" pending="Adding..." clear className="flex flex-col gap-4">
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
          <p className="hc-caption text-xs">A new item shows a plain sprite; photos come with the catalogue file.</p>
        </KeepForm>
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
  const form = running > 0 ? { percent: running, ends: saleEndField(sale?.endsAt ?? null), open: "Change the sale", save: "Save sale" } : { percent: undefined, ends: "", open: "Start a sale", save: "Start sale" };
  return (
    <Card className="sp-add">
      <CardHeader title="Shop-wide sale" icon="bag" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="hc-caption text-sm">{saleStatus(sale, running)}</p>
        {sale ? <EndSaleForm ended={running === 0} /> : null}
      </div>
      <Details summary={form.open}>
        <KeepForm key={`${form.percent}|${form.ends}`} action={setSale} submit={form.save} pending="Saving..." size="sm" className="flex flex-wrap items-end gap-3">
          <Field label="Percent off">
            <Input name="percent" type="number" min={1} max={SALE_MAX_PERCENT} step={1} required defaultValue={form.percent} className="w-28" />
          </Field>
          <Field label="Ends (UTC), optional">
            <Input name="endsAt" type="datetime-local" defaultValue={form.ends} />
          </Field>
          <p className="hc-caption basis-full text-xs">Adds to a builder&apos;s own discount, up to {DISCOUNT_CAP_PERCENT}% off in all.</p>
        </KeepForm>
      </Details>
    </Card>
  );
}

function EndSaleForm({ ended }: { ended: boolean }) {
  return <KeepForm action={endSale} submit={ended ? "Clear" : "End sale now"} pending="Ending..." variant="outline" size="sm" confirm={ended ? undefined : "End the shop-wide sale now?"} />;
}

function Select({ name, label, value, all, options }: { name: string; label: string; value: string; all: string; options: [string, string][] }) {
  return (
    <NativeSelect name={name} aria-label={label} defaultValue={value}>
      <option value="">{all}</option>
      {options.map(([key, text]) => (
        <option key={key} value={key}>{text}</option>
      ))}
    </NativeSelect>
  );
}

// A plain GET form: the search and filters live in the address. Keyed by them, so a link that changes the address resets the fields.
function Filters({ query, kinds }: { query: CatalogueQuery; kinds: string[] }) {
  const filtered = Boolean(query.q || query.kind || query.status || query.stock);
  return (
    <form key={catalogueHref(query, 1)} action="/shop" className="sp-filters" role="search">
      <Input name="q" type="search" aria-label="Search by name or SKU" placeholder="Search by name or SKU..." defaultValue={query.q} />
      <Select name="kind" label="Category" value={query.kind} all="All categories" options={kinds.map((kind) => [kind, kind])} />
      <Select name="status" label="Status" value={query.status} all="Any status" options={Object.entries(STATUS_FILTERS)} />
      <Select name="stock" label="Stock" value={query.stock} all="Any stock" options={Object.entries(STOCK_FILTERS)} />
      <Button type="submit" variant="outline">Filter</Button>
      {filtered ? <ButtonLink href="/shop" variant="ghost" size="sm">Clear</ButtonLink> : null}
    </form>
  );
}

// The real catalogue, for owners: every item, searchable, with its price, stock and whether participants see it. Names, descriptions
// and photos start from the catalogue file through the seed; an item edited here keeps its new words.
export async function RealShop({ query }: { query: CatalogueQuery }) {
  const [items, sale] = await Promise.all([listStaffCatalogue(), readShopSale()]);
  const kinds = [...new Set(items.map((item) => item.kind))].sort();
  const view = viewCatalogue(items, query);
  return (
    <div className="sp-page flex flex-col gap-4">
      <PageHeader title="Shop" description="The shop participants see. Open an item to change it." />
      <ShopNotices>
        <SaleCard sale={sale} now={new Date()} />
        <AddItemCard kinds={kinds} />
        {items.length === 0 ? (
          <Card>
            <EmptyState title="The shop is not seeded yet" icon="bag">Run the shop seed to add the catalogue to the database.</EmptyState>
          </Card>
        ) : (
          <section aria-label="Catalogue" className="flex flex-col gap-3">
            <Filters query={query} kinds={kinds} />
            <p className="hc-caption text-sm">
              {view.matches === 0
                ? "No item matches."
                : `Showing ${view.first + 1}-${view.first + view.shown.length} of ${view.matches} item${view.matches === 1 ? "" : "s"}${view.matches === items.length ? "" : ` (${items.length} in the shop)`}.`}
            </p>
            {view.shown.length > 0 ? (
              <ul className="sp-rows">
                {view.shown.map((item) => <ItemRow key={item.id} item={item} kinds={kinds} />)}
              </ul>
            ) : null}
            <Pagination page={view.page} totalPages={view.pages} hrefFor={(page) => catalogueHref(query, page)} />
          </section>
        )}
      </ShopNotices>
    </div>
  );
}
