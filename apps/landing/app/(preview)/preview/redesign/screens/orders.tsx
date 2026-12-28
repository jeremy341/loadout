import { OrdersView } from "@/app/_components/platform/OrdersView";
import type { ViewOrder } from "@/lib/platform/orders-view";
import type { TrackHours } from "@/lib/platform/shop";
import { PreviewShell } from "./shell";

const APPROVED: TrackHours = { Tools: 0, Systems: 28.5, Compute: 0, Hardware: 10 };

// Made-up orders of real catalogue items, one in each state the list draws.
const ORDERS: ViewOrder[] = [
  { id: "lo-1118", number: "LO-1118", status: "placed", dates: { placed: "2026-12-26" }, lines: [{ itemId: "usb-c-dock", quantity: 1 }, { itemId: "screwdriver-set", quantity: 1 }] },
  { id: "lo-1097", number: "LO-1097", status: "shipped", dates: { placed: "2026-12-09", packed: "2026-12-11", shipped: "2026-12-15" }, lines: [{ itemId: "mechanical-keyboard", quantity: 1 }] },
  { id: "lo-1063", number: "LO-1063", status: "delivered", dates: { placed: "2026-11-09", packed: "2026-11-12", shipped: "2026-11-14", delivered: "2026-11-21" }, lines: [{ itemId: "multimeter", quantity: 1 }, { itemId: "pico-w", quantity: 2 }] },
  { id: "lo-1051", number: "LO-1051", status: "placed", dates: { placed: "2026-10-20" }, cancelled: true, cancelledOn: "2026-10-21", lines: [{ itemId: "ergonomic-mouse", quantity: 1 }] },
  { id: "lo-1042", number: "LO-1042", status: "delivered", dates: { placed: "2026-10-02", packed: "2026-10-04", shipped: "2026-10-06", delivered: "2026-10-12" }, lines: [{ itemId: "breadboard-kit", quantity: 1 }] },
];

export default function OrdersScreen() {
  return (
    <PreviewShell current="/dashboard/orders">
      <OrdersView tab="orders" orders={ORDERS} wishlist={[]} approved={APPROVED} />
    </PreviewShell>
  );
}
