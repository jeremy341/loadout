import { ShopView } from "@/app/_components/platform/ShopView";
import { lockFor, priceFor, shopItemById, type ShopItem, type TrackHours } from "@/lib/platform/shop";
import { PreviewShell } from "./shell";

const IDS = [
  "flipper-zero", "raspberry-pi-5", "esp32-starter-kit", "bambu-a1-mini", "mechanical-keyboard", "pinecil", "bench-psu", "oscilloscope",
  "arduino-uno", "logic-analyzer", "framework-12", "sensor-kit", "multimeter", "airpods", "conference-grant", "ergonomic-mouse",
];
const APPROVED: TrackHours = { Tools: 0, Systems: 28.5, Compute: 0, Hardware: 10 };
const AVAILABLE = 385;

// The Shop with made-up numbers and real catalogue items.
export default function ShopScreen() {
  const items = IDS.map(shopItemById).filter((item): item is ShopItem => item !== null);
  const pinned = shopItemById("flipper-zero")!;
  const price = priceFor(pinned, APPROVED);
  const goal = {
    item: { ...pinned, stock: null },
    price,
    lock: lockFor(pinned, APPROVED),
    percent: Math.min(100, Math.floor((AVAILABLE / price.final) * 100)),
    left: Math.max(0, price.final - AVAILABLE),
  };
  return (
    <PreviewShell current="/dashboard/shop">
      <ShopView
        items={items}
        query={{ q: "", tag: null, sort: "featured", afford: false }}
        page={1}
        approved={APPROVED}
        available={AVAILABLE}
        pending={90}
        saved={["flipper-zero", "raspberry-pi-5", "bambu-a1-mini"]}
        sale={0}
        saleEnds={null}
        goal={goal}
      />
    </PreviewShell>
  );
}
