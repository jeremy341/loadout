import { OrdersView } from "@/app/_components/platform/OrdersView";
import { wishlistEntries } from "@/lib/platform/orders";
import type { TrackHours } from "@/lib/platform/shop";
import { PreviewShell } from "./shell";

const APPROVED: TrackHours = { Tools: 0, Systems: 28.5, Compute: 0, Hardware: 10 };

// The wishlist tab with ordering closed.
export default function WishlistScreen() {
  return (
    <PreviewShell current="/dashboard/orders">
      <OrdersView tab="wishlist" orders={[]} wishlist={wishlistEntries(["flipper-zero", "oscilloscope", "raspberry-pi-5", "framework-12"], APPROVED)} approved={APPROVED} />
    </PreviewShell>
  );
}
