import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { Badge, Card, CardHeader, DescriptionList, PageHeader, Timeline, formatDateTime, ButtonLink, Callout } from "@/reviewer-dash/app/_ui/ui";
import { customOrdersEnabled } from "@/lib/platform/custom-orders";
import { customOrderForStaff } from "@/lib/platform/custom-orders-data";
import { formatOre } from "@/lib/platform/ledger";
import { CustomOrderDecisionForms } from "../DecisionForms";
import { CustomOrderStatusBadge } from "../CustomOrderStatusBadge";

export const dynamic = "force-dynamic";

export default async function CustomOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requirePage("reviewer");
  if (!access) notFound();
  const { id } = await params;
  const order = await customOrderForStaff(id);
  if (!order) notFound();
  const enabled = customOrdersEnabled();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Custom Order"
        description={`Review ${order.itemName ?? "a request with details removed"} for ${order.participant?.displayName ?? "the participant"}.`}
        actions={<ButtonLink href="/custom-orders" variant="outline" size="sm">Request queue</ButtonLink>}
      />
      {!enabled ? <Callout tone="warning"><strong>Custom Orders are paused.</strong> This record is read-only while the feature flag is off.</Callout> : null}

      <Card>
        <CardHeader title="Request details" action={<CustomOrderStatusBadge status={order.status} />} />
        <DescriptionList items={[
          ["Item requested", order.itemName ?? "Request details removed"],
          ["Participant", `${order.participant?.displayName ?? "Unknown participant"}${order.participant?.handle ? ` (@${order.participant.handle})` : ""}`],
          ["Country", order.country ?? "Removed"],
          ["Supplier", order.supplierUrl ? <a key="supplier" href={order.supplierUrl} target="_blank" rel="noopener noreferrer" className="hc-link">{order.supplierUrl}</a> : "Removed"],
          ["Key specifications", order.specifications ?? "Removed"],
          ["Technical use", order.technicalUse ?? "Removed"],
          ["Project link", order.projectUrl ? (order.projectUrl.startsWith("https:") ? <a key="project-external" href={order.projectUrl} target="_blank" rel="noopener noreferrer" className="hc-link">{order.projectUrl}</a> : <Link key="project-internal" href={order.projectUrl} className="hc-link">{order.projectUrl}</Link>) : "Not supplied"],
          ["Submitted", formatDateTime(order.createdAt)],
        ]} />
      </Card>

      {order.currentQuote ? (
        <Card>
          <CardHeader title={`Current quote, version ${order.currentQuote.version}`} />
          <DescriptionList items={[
            ["Exact item", order.currentQuote.exactItem],
            ["Base Ore price", formatOre(order.currentQuote.baseOre)],
            ["Related tracks", order.currentQuote.tracks.length ? order.currentQuote.tracks.join(", ") : "General item"],
            ["Working level discount", `${order.currentQuote.discountPercent}% — ${order.currentQuote.discountNote}`],
            ["Price without Requisition", formatOre(order.currentQuote.priceWithoutRequisitionOre)],
            ["Requisition eligibility", order.currentQuote.requisitionNote],
            ["Price with Requisition", order.currentQuote.requisitionEligible ? formatOre(order.currentQuote.priceWithRequisitionOre) : "Not eligible"],
            ["Delivery terms", order.currentQuote.deliveryTerms],
          ]} />
          {order.acceptance ? <Callout tone="success"><strong>Accepted.</strong> {formatOre(order.acceptance.totalOre)} was debited. {order.acceptance.requisitionTrack ? `${order.acceptance.requisitionTrack} Requisition used.` : "No Requisition used."}</Callout> : null}
        </Card>
      ) : null}

      {order.quotes.length > 0 ? (
        <Card padding="compact">
          <CardHeader title="Quote history" count={order.quotes.length} />
          <ol className="space-y-3">
            {order.quotes.map((quote) => (
              <li key={quote.id} className="border-t border-[var(--border)] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>Version {quote.version}: {quote.exactItem}</strong>
                  {quote.id === order.currentQuoteId ? <Badge tone="info">Current</Badge> : null}
                  {order.acceptance?.quoteId === quote.id ? <Badge tone="success">Accepted</Badge> : null}
                </div>
                <p className="hc-caption mt-1">Base {formatOre(quote.baseOre)} · {formatOre(quote.priceWithoutRequisitionOre)} without Requisition · {formatDateTime(quote.createdAt)}</p>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Status history" count={order.events.length} />
        <Timeline
          empty="No status changes yet"
          entries={order.events.map((event) => ({
            key: event.id,
            title: <span>{event.toStatus.replaceAll("_", " ")}{event.quoteVersion ? ` · quote v${event.quoteVersion}` : ""}</span>,
            meta: `${event.actorType === "reviewer" ? "Staff" : "Participant"} · ${formatDateTime(event.createdAt)}`,
            body: event.note,
          }))}
        />
      </Card>

      <Card>
        <CardHeader title="Review decision" />
        <CustomOrderDecisionForms orderId={order.id} status={order.status} enabled={enabled} />
      </Card>
    </div>
  );
}
