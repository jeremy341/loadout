import { ShopItemView } from "@/app/_components/platform/ShopItemView";
import { requisitionsAvailable, requisitionsEarned } from "@/lib/platform/requisitions";
import { shopItemById, type TrackHours } from "@/lib/platform/shop";
import { PreviewShell } from "./shell";

const APPROVED: TrackHours = { Tools: 0, Systems: 28.5, Compute: 0, Hardware: 10 };

// A real catalogue item with made-up progress, while ordering is closed.
export default function ShopItemScreen() {
  return (
    <PreviewShell current="/dashboard/shop">
      <ShopItemView
        item={shopItemById("raspberry-pi-5")!}
        approved={APPROVED}
        sale={0}
        requisitions={requisitionsAvailable(requisitionsEarned(APPROVED), [])}
        wanted={false}
        saved
        order={null}
      />
    </PreviewShell>
  );
}
