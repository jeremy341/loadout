import { CustomOrdersView } from "@/app/_components/platform/custom-orders/CustomOrdersView";
import { PreviewShell } from "./shell";

// Custom Orders while requests are open, with three made-up ones.
export default function CustomOrdersScreen() {
  return (
    <PreviewShell current="/dashboard/custom-orders">
      <CustomOrdersView
        enabled
        permission={{ ok: true, provisional: true }}
        requests={[
          { id: "sample-1", itemName: "Load cell kit, 5 kg", status: "quoted", country: "Portugal", quoteOre: 240, updatedAt: new Date("2026-12-22T10:00:00Z") },
          { id: "sample-2", itemName: "NEMA 17 stepper, 1.8 degrees", status: "changes_requested", country: "Portugal", quoteOre: null, updatedAt: new Date("2026-12-18T10:00:00Z") },
          { id: "sample-3", itemName: "Lattice ECP5 board", status: "shipped", country: "Portugal", quoteOre: 910, updatedAt: new Date("2026-11-30T10:00:00Z") },
        ]}
      />
    </PreviewShell>
  );
}
