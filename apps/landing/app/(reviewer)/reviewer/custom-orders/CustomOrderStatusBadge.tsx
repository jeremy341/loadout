import { Badge, type Tone } from "@/reviewer-dash/app/_ui/ui";

const LABELS: Record<string, string> = {
  submitted: "Submitted",
  changes_requested: "Changes requested",
  quoted: "Quoted",
  accepted: "Accepted",
  declined: "Declined",
  offer_declined: "Quote declined",
};

const TONES: Record<string, Tone> = {
  submitted: "warning",
  changes_requested: "warning",
  quoted: "info",
  accepted: "success",
  declined: "danger",
  offer_declined: "neutral",
};

export function CustomOrderStatusBadge({ status }: Readonly<{ status: string }>) {
  return <Badge tone={TONES[status] ?? "neutral"}>{LABELS[status] ?? "Unknown status"}</Badge>;
}
