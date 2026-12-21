import { listStaffCatalogue, STOCK_MAX, type StaffCatalogueItem } from "@/lib/platform/shop-admin-data";
import { ActionButton, Badge, ButtonLink, Card, CardHeader, EmptyState, Flash, Input, PageHeader, Table } from "@/reviewer-dash/app/_ui/ui";
import { setItemStock, showShopItem } from "./real-actions";

const OK_MESSAGE: Record<string, string> = { shown: "Item shown in the shop.", hidden: "Item hidden from the shop.", stock: "Stock saved." };

function StockForm({ item, option, units }: { item: StaffCatalogueItem; option: string; units: number }) {
  const label = option ? `Units left of ${item.name}, ${option}` : `Units left of ${item.name}`;
  return (
    <form action={setItemStock} className="flex items-center gap-2">
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="option" value={option} />
      {option && <span className="hc-caption text-xs">{option}</span>}
      <Input name="stock" type="number" min={0} max={STOCK_MAX} step={1} defaultValue={units} aria-label={label} className="w-24" />
      <ActionButton variant="ghost" size="sm" pendingLabel="Saving...">Save</ActionButton>
    </form>
  );
}

// The real catalogue, for owners: every seeded item with its price, stock and whether participants see it. Names, descriptions and
// photos come from the catalogue file through the seed; the price is changed on Item details.
export async function RealShop({ ok, error }: { ok?: string; error?: string }) {
  const items = await listStaffCatalogue();
  const okMessage = ok ? (OK_MESSAGE[ok] ?? null) : null;
  return (
    <div className="sp-page flex flex-col gap-6">
      <PageHeader
        title="Shop"
        count={items.length}
        description="The shop participants see. Hide an item or set its units left here; set its price on Item details. Names, descriptions and photos come from the catalogue file and the shop seed."
        actions={<ButtonLink href="/shop-detail" variant="outline" size="sm" icon="search">Item details</ButtonLink>}
      />
      {(error || okMessage) && (
        <div role={error ? "alert" : "status"}>
          <Flash error={error ?? null} ok={okMessage} />
        </div>
      )}
      <Card padding="flush">
        <CardHeader title="Catalogue" icon="bag" count={items.length} />
        {items.length === 0 ? (
          <EmptyState title="The shop is not seeded yet" icon="bag">Run the shop seed to add the catalogue to the database.</EmptyState>
        ) : (
          <Table headers={["Item", "Price", "Units left", "Shown"]}>
            {items.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="min-w-48">
                  <span className="font-bold">{item.name}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    <Badge outline>{item.kind}</Badge>
                    {item.limited && <Badge tone="warning">Limited</Badge>}
                    {!item.shown && <Badge tone="warning">Hidden</Badge>}
                  </span>
                </td>
                <td className="whitespace-nowrap">{item.baseOre.toLocaleString("en-GB")} Ore</td>
                <td>
                  {item.stock.length === 0 ? (
                    <span className="hc-caption text-sm">No stock row: run the shop seed.</span>
                  ) : (
                    <div className="flex flex-col gap-1">{item.stock.map((row) => <StockForm key={row.option} item={item} option={row.option} units={row.units} />)}</div>
                  )}
                </td>
                <td>
                  <form action={showShopItem}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="shown" value={item.shown ? "0" : "1"} />
                    <ActionButton variant="outline" size="sm" icon={item.shown ? "private" : "view"} pendingLabel={item.shown ? "Hiding..." : "Showing..."}>
                      {item.shown ? "Hide" : "Show"}
                    </ActionButton>
                  </form>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
