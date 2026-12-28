import { CustomOrderView, type CustomOrderDetail } from "@/app/_components/platform/custom-orders/CustomOrderView";
import { PreviewShell } from "./shell";

const at = (day: string) => new Date(`2026-12-${day}T10:00:00Z`);

const quote = {
  id: "quote-2",
  version: 2,
  exactItem: "Load cell kit, 5 kg, with an HX711 amplifier board",
  baseOre: 250,
  discountPercent: 4,
  discountNote: "Hardware level discount.",
  priceWithoutRequisitionOre: 240,
  requisitionEligible: false,
  requisitionNote: "Requisitions need an item of 400 Ore or more.",
  priceWithRequisitionOre: 240,
  deliveryTerms: "Sent by the supplier. The delivery date is not known yet.",
  createdAt: at("22"),
};

const ORDER: CustomOrderDetail = {
  id: "sample-1",
  itemName: "Load cell kit, 5 kg",
  status: "quoted",
  country: "Portugal",
  supplierUrl: "https://example.com/load-cell-kit",
  specifications: "Four 5 kg half-bridge cells and an amplifier board that runs at 3.3 V.",
  technicalUse: "Weighs the force on the drill while it cuts, so Drill Bot can stop before the bit snaps.",
  projectUrl: null,
  createdAt: at("14"),
  orderedAt: null,
  shippedAt: null,
  deliveredAt: null,
  trackingNumber: null,
  carrier: null,
  currentQuote: quote,
  quotes: [{ ...quote, id: "quote-1", version: 1, exactItem: "Load cell kit, 5 kg", baseOre: 230, priceWithoutRequisitionOre: 221, createdAt: at("19") }, quote],
  events: [
    { id: "event-1", toStatus: "submitted", note: null, quoteVersion: null, createdAt: at("14") },
    { id: "event-2", toStatus: "quoted", note: null, quoteVersion: 1, createdAt: at("19") },
    { id: "event-3", toStatus: "quoted", note: "Added the amplifier board.", quoteVersion: 2, createdAt: at("22") },
  ],
  acceptance: null,
};

// One made-up request with a quote to answer.
export default function CustomOrderScreen() {
  return (
    <PreviewShell current="/dashboard/custom-orders">
      <CustomOrderView order={ORDER} stage="quoted" enabled canUseRequisition={false} />
    </PreviewShell>
  );
}
