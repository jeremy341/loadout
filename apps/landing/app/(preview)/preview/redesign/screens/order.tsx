import { OrderView } from "@/app/_components/platform/OrderView";
import { PreviewShell } from "./shell";

// One made-up order that is on its way.
export default function OrderScreen() {
  return (
    <PreviewShell current="/dashboard/orders">
      <OrderView
        order={{
          id: "lo-1097",
          number: "LO-1097",
          status: "shipped",
          dates: { placed: "2026-12-09", packed: "2026-12-11", shipped: "2026-12-15" },
          lines: [{ itemId: "mechanical-keyboard", quantity: 1 }, { itemId: "usb-c-cable", quantity: 2 }],
          tracking: { number: "SAMPLE-0000-1097", carrier: "Sample Post" },
        }}
        approved={{ Tools: 0, Systems: 28.5, Compute: 0, Hardware: 10 }}
      />
    </PreviewShell>
  );
}
