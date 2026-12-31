import type { StatusTone } from "@/components/ui/statuses";
import "@/components/ui/status.css";

// Where a Custom Order request stands, in the builder's words, which say more than the shared Status labels.
const STATUS: Readonly<Record<string, { label: string; tone: StatusTone }>> = {
  submitted: { label: "Submitted", tone: "info" },
  changes_requested: { label: "Changes requested", tone: "warning" },
  quoted: { label: "Quote ready", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  declined: { label: "Declined by staff", tone: "neutral" },
  offer_declined: { label: "Quote declined", tone: "neutral" },
  cancelled: { label: "Cancelled and refunded", tone: "neutral" },
  ordered: { label: "Ordered from a supplier", tone: "info" },
  shipped: { label: "Shipped", tone: "info" },
  delivered: { label: "Delivered", tone: "success" },
};

export const requestStatusLabel = (status: string, otherwise: string): string => STATUS[status]?.label ?? otherwise;

export function RequestStatus({ status }: Readonly<{ status: string }>) {
  return <span className="pf-co-status ui-status" data-tone={STATUS[status]?.tone}>{requestStatusLabel(status, "Request status")}</span>;
}
