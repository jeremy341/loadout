import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CustomOrderView } from "@/app/_components/platform/custom-orders/CustomOrderView";
import { customOrdersEnabled } from "@/lib/platform/custom-orders";
import { customOrderForParticipant, customOrderRequisitionsForPerson } from "@/lib/platform/custom-orders-data";
import { customStage } from "@/lib/platform/fulfilment-desk-data";
import { requireViewer } from "@/lib/platform/session";

export const metadata: Metadata = { title: "Custom Order - LOADOUT" };

export default async function CustomOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  const order = await customOrderForParticipant(viewer.id, id);
  if (!order) notFound();
  const stage = customStage({ ...order, claimedById: null });
  const quote = order.currentQuote;
  const available = quote?.requisitionEligible ? await customOrderRequisitionsForPerson(viewer.id) : null;
  const canUseRequisition = Boolean(available && quote?.tracks.some((track) => (available[track as keyof typeof available] ?? 0) > 0));

  return <CustomOrderView order={order} stage={stage && stage !== "placed" ? stage : order.status} enabled={customOrdersEnabled()} canUseRequisition={canUseRequisition} />;
}
