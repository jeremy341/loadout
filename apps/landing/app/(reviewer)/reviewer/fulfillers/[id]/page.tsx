import { notFound } from "next/navigation";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { listFulfillerIds } from "@/reviewer-dash/lib/db";
import { loadFulfiller, type FulfillerView } from "@/reviewer-dash/lib/deskViews";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { removeFulfillerAction } from "@/reviewer-dash/app/actions";
import DataNote from "@/reviewer-dash/app/_ui/DataNote";
import { STAGE_LABEL, STAGE_TONE } from "../../fulfillment/shared";
import { SlackHandle } from "@/app/(reviewer)/reviewer/fulfillment/SlackHandle";
import {
  ActionButton,
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyRow,
  Mono,
  PageHeader,
  Stat,
  StatGrid,
  Table,
  TextLink,
  formatDate,
  formatDateTime,
} from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

const HISTORY_LIMIT = 100;

function fmtDuration(seconds: number): string {
  if (seconds <= 0) return "-";
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export default async function FulfillerPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("owner");
  const { id } = await params;
  let slackId: string;
  try {
    slackId = decodeURIComponent(id);
  } catch {
    // A malformed percent escape in the address is a bad request, not a server error.
    notFound();
  }

  const fulfillerIds = await listFulfillerIds();
  if (!fulfillerIds.includes(slackId)) notFound();

  const loaded = await loadFulfiller(slackId, HISTORY_LIMIT);
  if (loaded === null) notFound();
  const back = (
    <div>
      <ButtonLink href="/fulfillment?status=fulfillers" variant="ghost" size="sm" icon="view-back">
        Fulfillers
      </ButtonLink>
    </div>
  );
  if (loaded.source === "unavailable") {
    return (
      <div className="flex flex-col gap-6">
        {back}
        <PageHeader title={<SlackHandle id={slackId} fallback={slackId} />} />
        <NotAvailableYet>No database is connected, so this fulfiller&rsquo;s orders are not available yet.</NotAvailableYet>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {back}
      <FulfillerBody slackId={slackId} view={loaded.data} sample={loaded.source === "sample"} />
    </div>
  );
}

function FulfillerBody({ slackId, view, sample }: { slackId: string; view: FulfillerView; sample: boolean }) {
  const { name, orders, stats: s } = view;
  return (
    <>
      <PageHeader
        title={<SlackHandle id={slackId} fallback={name} />}
        description={
          <>
            <Mono>{slackId}</Mono>, last activity {s.lastActivity ? formatDate(s.lastActivity) : "never"}
          </>
        }
        actions={
          <form action={removeFulfillerAction}>
            <input type="hidden" name="slackId" value={slackId} />
            <ActionButton
              variant="danger"
              pendingLabel="Removing..."
              confirm={`Remove ${name} as a fulfiller?`}
              icon="member-remove"
            >
              Remove fulfiller
            </ActionButton>
          </form>
        }
      />

      {sample && <DataNote kind="sample">Stats and order history use fixture orders.</DataNote>}
      <StatGrid>
        <Stat label="Orders claimed" value={s.claimed} />
        <Stat label="Shipped" value={s.shipped} />
        <Stat label="Delivered" value={s.done} />
        <Stat label="In queue now" value={s.inQueue} tone={s.inQueue > 0 ? "warning" : undefined} />
        <Stat label="Avg claim to ship" value={fmtDuration(s.avgShipSeconds)} />
        <Stat label="Fulfiller pay" value="Not set" hint="The owner has not decided it" />
      </StatGrid>

      <OrderHistory orders={orders} />
    </>
  );
}

function OrderHistory({ orders }: { orders: FulfillerView["orders"] }) {
  return (
    <Card padding="flush">
      <CardHeader
        title={orders.length === HISTORY_LIMIT ? `Order history (last ${HISTORY_LIMIT})` : "Order history"}
        icon="history"
        count={orders.length}
      />
      <Table headers={["Item", "Builder", "Status", "Tracking", "Claimed", "Shipped"]}>
        {orders.length === 0 && <EmptyRow colSpan={6} title="No orders claimed yet" icon="package" />}
        {orders.map((o) => (
          <tr key={o.id}>
            <td className="font-bold">
              {o.quantity > 1 ? `${o.quantity}x ` : ""}
              {o.item_name || "(item removed)"}
            </td>
            <td>
              <TextLink href={`/players/${o.user_id}`}>{o.player_name}</TextLink>
            </td>
            <td>
              <Badge tone={STAGE_TONE[o.status] ?? "neutral"}>{STAGE_LABEL[o.status] ?? o.status}</Badge>
            </td>
            <td>{o.tracking ? <Mono>{o.tracking}</Mono> : <span className="hc-muted">-</span>}</td>
            <td className="hc-muted whitespace-nowrap">{formatDateTime(o.claimed_at)}</td>
            <td className="hc-muted whitespace-nowrap">{formatDateTime(o.shipped_at)}</td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
