import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import { CUSTOM_ORDERS_CLOSED_NOTICE } from "@/lib/platform/custom-orders";
import { SectionLine } from "../SectionLine";
import { PageNote } from "../PageNote";
import { OrePrice } from "../ShopCard";
import "../records.css";
import "./custom-orders.css";
import { DayLabel } from "./DayLabel";
import { CustomOrderRequestForm } from "./RequestForm";
import { RequestStatus } from "./RequestStatus";

export type CustomOrderRow = {
  id: string;
  itemName: string | null;
  // The request's status, or how far an accepted one has got.
  status: string;
  country: string | null;
  quoteOre: number | null;
  updatedAt: Date;
};

type Props = {
  enabled: boolean;
  permission: { ok: true; provisional: boolean } | { ok: false; message: string };
  requests: readonly CustomOrderRow[];
};

function Requests({ requests }: Readonly<Pick<Props, "requests">>) {
  return (
    <section aria-labelledby="my-custom-orders">
      <SectionLine id="my-custom-orders" title="Your requests" count={<>{requests.length}<span className="pf-sr"> in all</span></>} />
      {requests.length === 0 ? (
        <EmptyState className="pf-rec-empty">No Custom Orders yet.</EmptyState>
      ) : (
        <ul className="pf-co-list pf-rec-list pf-plate">
          {requests.map((request) => (
            <li key={request.id}>
              <Link className="pf-co-record" href={`/dashboard/custom-orders/${request.id}`}>
                <span className="pf-co-record-main">
                  <strong className="pf-co-record-title">{request.itemName ?? "Request details removed"}</strong>
                  <span className="pf-co-muted">Country: {request.country ?? "Removed"}. <span className="pf-co-when">Updated <DayLabel value={request.updatedAt} /></span></span>
                </span>
                {request.quoteOre !== null ? (
                  <span className="pf-co-record-quote">
                    <span className="pf-co-muted">Current quote</span> <OrePrice base={request.quoteOre} final={request.quoteOre} />
                  </span>
                ) : null}
                <RequestStatus status={request.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// The Custom Orders page as plain props: the request form with the requests beside it, or the requests alone while no form is open.
export function CustomOrdersView({ enabled, permission, requests }: Readonly<Props>) {
  const open = enabled && permission.ok;
  return (
    <div className="pf-co-page">
      <PageHeader title="Custom Orders" lead={<>Request a technical item that is not in the <Link href="/dashboard/shop">Shop</Link>.</>} />
      {enabled ? (
        <PageNote label="Staging workflow">
          Accepting a quote records an Ore debit here. It does not place an external supplier order or guarantee delivery.
          {permission.ok && permission.provisional ? " The level or tier requirement is still being decided and is not enforced right now." : ""}
        </PageNote>
      ) : (
        <PageNote label="Deferred until after the first run">{CUSTOM_ORDERS_CLOSED_NOTICE}</PageNote>
      )}
      {enabled && !permission.ok ? <Callout tone="warning" title="You cannot request an item yet">{permission.message}</Callout> : null}

      {open ? (
        <div className="pf-rec-page">
          <div className="pf-rec-main"><CustomOrderRequestForm /></div>
          <div className="pf-rec-side"><Requests requests={requests} /></div>
        </div>
      ) : (
        <Requests requests={requests} />
      )}
    </div>
  );
}
