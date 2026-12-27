import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePage, type AdminAccess } from "@/reviewer-dash/lib/guard";
import HubTabs from "@/reviewer-dash/app/_ui/HubTabs";
import { buildNav, hubTabsFor } from "@/reviewer-dash/app/_ui/nav";
import { audit } from "@/reviewer-dash/lib/audit";
import { Badge, Callout, Card, CardHeader, DescriptionList, Timeline, formatDate, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { bannedBuyerState } from "@/lib/platform/banned-buyer";
import { customOrdersEnabled } from "@/lib/platform/custom-orders";
import { db } from "@/lib/platform/db";
import { customOrderForStaff } from "@/lib/platform/custom-orders-data";
import { addressState, budgetCents, CUSTOM_STATUS_LABEL, deskRefFor, formatUsd, nextStep, parseDeskFilters, parseDeskRef, supplierFromUrl } from "@/lib/platform/fulfilment-desk";
import { customStage, deskShopOrder, listDeskRows, rosterName, type DeskShopOrder } from "@/lib/platform/fulfilment-desk-data";
import { formatOre } from "@/lib/platform/ledger";
import { USD_PER_TEN_ORE } from "@/lib/platform/review";
import { customBudgetOre } from "@/lib/platform/custom-fulfilment-data";
import { openShipTo, shipToLines } from "@/lib/platform/ship-to";
import { canSeeBuyerDetails } from "@/lib/reviewer/access";
import { CustomOrderDecisionForms } from "../CustomOrderDecisions";
import { BannedBuyer } from "../BannedBuyer";
import { CustomSteps } from "../CustomSteps";
import { DeskFlash } from "../DeskForm";
import { History, NextStepPanel, ShipToPanel, StageBadge, Steps } from "../parts";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import { DeskBackLink } from "../DeskMemory";
import "../desk.css";

export const dynamic = "force-dynamic";

// The way back to the list, and on to the order that has waited longest for a claim. A viewer with Fulfilment's tab strip (an owner)
// has the Orders tab under the head, so the way back shows only to someone without it (a fulfiller).
async function BackLink({ access, current }: { access: AdminAccess; current: string }) {
  const waiting = await listDeskRows(parseDeskFilters({ stage: "placed" }, access.isOwner), { personId: access.session.personId, isOwner: access.isOwner });
  const next = waiting.rows.find((row) => row.ref !== current);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {hubTabsFor("/fulfillment", buildNav(access)) ? <span /> : <DeskBackLink />}
      {next ? (
        <Link href={`/fulfillment/${next.ref}`} className="hc-link">
          Next unclaimed order →
        </Link>
      ) : null}
    </div>
  );
}

function BudgetLine({ order }: { order: DeskShopOrder }) {
  const budget = formatUsd(order.budgetCents);
  const rate = `${order.totalOre.toLocaleString("en-GB")} Ore at $${USD_PER_TEN_ORE.toFixed(2)} per 10 Ore`;
  if (order.paidCents === null) return <p>Budget <strong>{budget}</strong>: {rate}.</p>;
  const difference = order.budgetCents - order.paidCents;
  return (
    <p>
      Budget <strong>{budget}</strong> ({rate}). Paid <strong>{formatUsd(order.paidCents)}</strong>,{" "}
      {difference >= 0
        ? `${formatUsd(difference)} under budget.`
        : `${formatUsd(-difference)} over budget${order.approvedCents !== null ? `, approved up to ${formatUsd(order.approvedCents)}` : ""}.`}
    </p>
  );
}

// Only web addresses are linked; anything else staff typed is left out.
function webLinks(line: { priceSourceUrl: string; altSourceUrl: string }): { href: string; label: string }[] {
  return [
    { href: line.priceSourceUrl, label: "Price source" },
    { href: line.altSourceUrl, label: "Alternative" },
  ].filter((link) => /^https?:\/\//i.test(link.href));
}

// The buyer's public profile on the main site, or for an owner their staff page when the main site's address is not set.
function profileHref(handle: string | null, isOwner: boolean): string | null {
  if (!handle) return null;
  const site = (process.env.NEXT_PUBLIC_LOADOUT_SITE_URL ?? "").trim().replace(/\/+$/, "");
  if (site) return `${site}/dashboard/builders/${encodeURIComponent(handle)}`;
  return isOwner ? `/players/u-${encodeURIComponent(handle)}` : null;
}

async function ShopOrderPage({ number, access }: { number: string; access: AdminAccess }) {
  const viewer = { personId: access.session.personId, isOwner: access.isOwner };
  const order = await deskShopOrder(number, viewer);
  if (!order) notFound();
  const state = addressState({ stage: order.stage, canSee: order.canSeeBuyer, hasAddress: order.shipTo !== null });
  // An address view is audited with the order only, never the address.
  if (state === "available") await audit({ action: "fulfillment.address_view", result: "ok", slackId: access.session.slackId, target: `order:${order.number}` });
  const next = nextStep({
    stage: order.stage,
    viewerIsOwner: access.isOwner,
    viewerIsLead: access.isFulfilmentLead,
    viewerIsClaimer: order.claim?.personId === viewer.personId,
    viewerIsBuyer: order.buyer.id === viewer.personId,
    claimerName: order.claim?.name ?? null,
    flagged: order.flagged,
    budget: formatUsd(Math.max(order.budgetCents, order.approvedCents ?? 0)),
    noParcel: order.noParcel,
  });
  const finished = order.stage === "delivered" || order.stage === "cancelled";
  const ban = finished ? null : await bannedBuyerState(db(), "shop", order.id, order.buyer.id);
  const profile = profileHref(order.buyer.handle, access.isOwner);
  const slack = order.canSeeBuyer && order.buyer.slackId ? `https://hackclub.slack.com/team/${encodeURIComponent(order.buyer.slackId)}` : null;
  const removedAs = order.stage === "delivered" || order.stage === "cancelled" ? order.stage : null;

  return (
    <div className="fd-page">
      <BackLink access={access} current={deskRefFor({ kind: "shop", number: order.number })} />
      <header className="fd-order-head">
        <h1 className="hc-title">{order.number}</h1>
        {order.flagged ? <Badge tone="danger" icon="important">Over budget</Badge> : null}
        {order.grant ? <Badge tone="neutral">Sent as a grant</Badge> : null}
        {order.noParcel ? <Badge tone="neutral">No parcel</Badge> : null}
        <span className="hc-caption">Shop order · placed {formatDate(order.createdAt)}</span>
      </header>
      <HubTabs />
      <BannedBuyer ban={ban} kind="shop" order={order.number} canAllow={access.isOwner && order.buyer.id !== viewer.personId} />

      <div className="fd-order">
        <aside className="fd-side" aria-label="Next step">
          <DeskFlash key={order.id}>
            <NextStepPanel order={order} next={next} />
          </DeskFlash>
        </aside>
        <div className="fd-main">
          <Steps order={order} />
          {order.noParcel ? null : <ShipToPanel state={state} order={order} removedAs={removedAs} />}

          <section className="fd-panel" aria-labelledby="fd-items-title">
            <h2 id="fd-items-title" className="hc-heading text-base">Items</h2>
            <div className="stk">
              <div className="hc-table-wrap" role="region" aria-labelledby="fd-items-title" tabIndex={0}>
                <table className="hc-table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Option</th>
                      <th scope="col">Quantity</th>
                      <th scope="col">Ore each</th>
                      <th scope="col">Where to buy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.lines.map((line, index) => (
                      <tr key={index}>
                        <td>{line.name}</td>
                        <td data-label="Option">{line.option || <span className="hc-muted">None</span>}</td>
                        <td className="tabular-nums" data-label="Quantity">{line.quantity}</td>
                        <td className="tabular-nums" data-label="Ore each">{line.unitOre.toLocaleString("en-GB")}</td>
                        <td data-label="Where to buy">
                          {webLinks(line).length === 0 ? (
                            <span className="hc-muted">No link</span>
                          ) : (
                            <span className="fd-links">
                              {webLinks(line).map((link) => (
                                <a key={link.label} href={link.href} className="hc-link" target="_blank" rel="noopener noreferrer">{link.label}</a>
                              ))}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="fd-total">Total <strong>{formatOre(order.totalOre)}</strong></p>
          </section>

          <section className="fd-panel" aria-labelledby="fd-budget-title">
            <h2 id="fd-budget-title" className="hc-heading text-base">Purchase</h2>
            <BudgetLine order={order} />
            {order.supplier ? <p className="hc-caption">Bought from {order.supplier}.</p> : null}
            {order.tracking ? (
              <p className="hc-caption">
                Tracking: {order.tracking.carrier ? `${order.tracking.carrier} ` : ""}
                <span className="font-mono">{order.tracking.number}</span>
              </p>
            ) : null}
          </section>

          <section className="fd-panel" aria-labelledby="fd-buyer-title">
            <h2 id="fd-buyer-title" className="hc-heading text-base">Buyer</h2>
            <DescriptionList
              items={[
                ["Handle", order.buyer.handle ? `@${order.buyer.handle}` : "None yet"],
                ["Name", order.canSeeBuyer ? order.buyer.displayName : "Shown to the fulfiller who claims it"],
                ["Country", order.country ?? "Not given"],
                ...(order.note ? [["Buyer's note", order.note] as [string, string]] : []),
                ...(order.cancelReason ? [["Cancel reason", order.cancelReason] as [string, string]] : []),
              ]}
            />
            {slack || profile ? (
              <p className="fd-links">
                {slack ? <a href={slack} className="hc-link" target="_blank" rel="noopener noreferrer">Message on Slack</a> : null}
                {profile ? <a href={profile} className="hc-link" target="_blank" rel="noopener noreferrer">Profile</a> : null}
              </p>
            ) : null}
          </section>

          <History events={order.events} />
        </div>
      </div>
    </div>
  );
}

async function CustomOrderPage({ id, access }: { id: string; access: AdminAccess }) {
  const order = await customOrderForStaff(id);
  if (!order) notFound();
  const enabled = customOrdersEnabled();
  const viewerId = access.session.personId;
  const stage = customStage(order);
  const isClaimer = order.claimedById === viewerId;
  const canSee = canSeeBuyerDetails({ claimedById: order.claimedById }, { personId: viewerId, isOwner: access.isOwner });
  const address = canSee && stage !== "delivered" ? openShipTo(order.shipTo) : null;
  if (address) await audit({ action: "fulfillment.address_view", result: "ok", slackId: access.session.slackId, target: `custom:${order.id}` });
  const claimerName = order.claimedById ? await rosterName(order.claimedById) : null;
  // Owners price, ask for changes or decline (the actions are owner-only), never on their own request.
  const mayDecide = access.isOwner && order.participant?.id !== access.session.personId;
  const short = order.id.slice(-6).toUpperCase();
  const buyerId = order.participant?.id;
  const ban = buyerId && stage && stage !== "delivered" && stage !== "cancelled" ? await bannedBuyerState(db(), "custom", order.id, buyerId) : null;

  return (
    <div className="fd-page">
      <BackLink access={access} current={`co-${order.id}`} />
      <header className="fd-order-head">
        <h1 className="hc-title">Custom {short}</h1>
        {stage ? <StageBadge stage={stage} /> : <Badge tone="info" outline>{CUSTOM_STATUS_LABEL[order.status] ?? "Unknown status"}</Badge>}
        <span className="hc-caption">Custom Order · submitted {formatDate(order.createdAt)}</span>
      </header>
      <HubTabs />
      <BannedBuyer ban={ban} kind="custom" order={order.id} canAllow={access.isOwner && buyerId !== viewerId} />

      <div className="fd-order">
        <aside className="fd-side" aria-label="Decision">
          <DeskFlash key={order.id}>
          <Card className="fd-next">
            <CardHeader title="Next step" />
            {stage ? (
              <CustomSteps
                held={Boolean(order.claimedById)}
                orderId={order.id}
                stage={stage}
                isClaimer={isClaimer}
                isLead={access.isOwner || access.isFulfilmentLead}
                isOwn={order.participant?.id === viewerId && !access.isOwner}
                mayCancel={access.isOwner && order.participant?.id !== viewerId && order.status === "accepted" && !order.shippedAt}
                claimerName={claimerName}
                budget={formatUsd(budgetCents(customBudgetOre(order)))}
                canSee={canSee}
                supplier={supplierFromUrl(order.supplierUrl)}
              />
            ) : !enabled ? (
              <Callout tone="warning"><strong>Custom Orders are paused.</strong> This record is read-only while the feature flag is off.</Callout>
            ) : mayDecide ? (
              <CustomOrderDecisionForms
                orderId={order.id}
                status={order.status}
                enabled={enabled}
                defaults={
                  order.currentQuote
                    ? {
                        exactItem: order.currentQuote.exactItem,
                        baseOre: order.currentQuote.baseOre,
                        tracks: order.currentQuote.tracks,
                        discountNote: order.currentQuote.discountNote,
                        requisitionEligible: order.currentQuote.requisitionEligible,
                        requisitionNote: order.currentQuote.requisitionNote,
                        deliveryTerms: order.currentQuote.deliveryTerms,
                      }
                    : { exactItem: (order.itemName ?? "").slice(0, 200) }
                }
              />
            ) : (
              <p className="fd-next-sentence">{access.isOwner ? "This is your own request. Another owner quotes, asks for changes or declines it." : "An owner quotes, asks for changes or declines Custom Orders."}</p>
            )}
          </Card>
          </DeskFlash>
        </aside>
        <div className="fd-main">
          {stage ? (
            <section className="fd-panel" aria-labelledby="fd-custom-shipto-title">
              <h2 id="fd-custom-shipto-title" className="hc-heading text-base">Ship to</h2>
              {stage === "delivered" || stage === "cancelled" ? (
                <p>The address was deleted when this order was {stage}.</p>
              ) : !canSee ? (
                <p>
                  Claim this order to see where it ships. Country: <strong>{order.country ?? "not given"}</strong>.
                </p>
              ) : address ? (
                <address className="fd-address">
                  {shipToLines(address).map((line, index) => (
                    <span key={index}>{line}</span>
                  ))}
                </address>
              ) : (
                <p><strong>Address not available.</strong> Ask the buyer in Slack before you ship.</p>
              )}
              {order.trackingNumber ? <p className="hc-caption">Tracking: {order.carrier ? `${order.carrier} ` : ""}<span className="font-mono">{order.trackingNumber}</span></p> : null}
            </section>
          ) : null}

          <section className="fd-panel" aria-labelledby="fd-request-title">
            <h2 id="fd-request-title" className="hc-heading text-base">Request</h2>
            <DescriptionList
              items={[
                ["Item requested", order.itemName ?? "Request details removed"],
                ["Handle", order.participant?.handle ? `@${order.participant.handle}` : "None yet"],
                ["Name", canSee ? (order.participant?.displayName ?? "Unknown participant") : "Shown to the fulfiller who claims it"],
                ["Country", order.country ?? "Removed"],
                ["Supplier", order.supplierUrl ? <a key="supplier" href={order.supplierUrl} target="_blank" rel="noopener noreferrer" className="hc-link">{order.supplierUrl}</a> : "Removed"],
                ["Key specifications", order.specifications ?? "Removed"],
                ["Technical use", order.technicalUse ?? "Removed"],
                ["Project link", order.projectUrl ? (order.projectUrl.startsWith("https:") ? <a key="project" href={order.projectUrl} target="_blank" rel="noopener noreferrer" className="hc-link">{order.projectUrl}</a> : <Link key="project" href={order.projectUrl} className="hc-link">{order.projectUrl}</Link>) : "Not supplied"],
                ["Submitted", formatDateTime(order.createdAt)],
              ]}
            />
          </section>

          {order.currentQuote ? (
            <section className="fd-panel" aria-labelledby="fd-quote-title">
              <h2 id="fd-quote-title" className="hc-heading text-base">Current quote, version {order.currentQuote.version}</h2>
              <DescriptionList
                items={[
                  ["Exact item", order.currentQuote.exactItem],
                  ["Base Ore price", formatOre(order.currentQuote.baseOre)],
                  ["Related tracks", order.currentQuote.tracks.length ? order.currentQuote.tracks.join(", ") : "General item"],
                  ["Working level discount", `${order.currentQuote.discountPercent}% — ${order.currentQuote.discountNote}`],
                  ["Price without Requisition", formatOre(order.currentQuote.priceWithoutRequisitionOre)],
                  ["Requisition eligibility", order.currentQuote.requisitionNote],
                  ["Price with Requisition", order.currentQuote.requisitionEligible ? formatOre(order.currentQuote.priceWithRequisitionOre) : "Not eligible"],
                  ["Delivery terms", order.currentQuote.deliveryTerms],
                ]}
              />
              {order.status === "cancelled" && order.acceptance ? (
                <Callout>
                  <strong>Cancelled.</strong> Refunded {formatOre(order.acceptance.totalOre)}{order.acceptance.requisitionTrack ? `, ${order.acceptance.requisitionTrack} Requisition returned` : ""}.
                </Callout>
              ) : order.acceptance ? (
                <Callout tone="success">
                  <strong>Accepted.</strong> {formatOre(order.acceptance.totalOre)} was debited. {order.acceptance.requisitionTrack ? `${order.acceptance.requisitionTrack} Requisition used.` : "No Requisition used."}
                </Callout>
              ) : null}
            </section>
          ) : null}

          {order.quotes.length > 1 ? (
            <section className="fd-panel" aria-labelledby="fd-quotes-title">
              <h2 id="fd-quotes-title" className="hc-heading text-base">Quote history</h2>
              <ol className="fd-history">
                {order.quotes.map((quote) => (
                  <li key={quote.id}>
                    <span>Version {quote.version}: {quote.exactItem}{quote.id === order.currentQuoteId ? " (current)" : ""}</span>
                    <span className="hc-caption">{formatOre(quote.priceWithoutRequisitionOre)} without Requisition · {formatDateTime(quote.createdAt)}</span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section className="fd-panel" aria-labelledby="fd-status-title">
            <h2 id="fd-status-title" className="hc-heading text-base">History</h2>
            <Timeline
              empty="No status changes yet"
              entries={order.events.map((event) => ({
                key: event.id,
                title: <span>{CUSTOM_STATUS_LABEL[event.toStatus] ?? event.toStatus}{event.quoteVersion ? ` · quote v${event.quoteVersion}` : ""}</span>,
                meta: `${event.actorType === "reviewer" ? "Staff" : event.actorType === "system" ? "Automatic" : "Participant"} · ${formatDateTime(event.createdAt)}`,
                body: event.note,
              }))}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ ref: string }> }) {
  const ref = parseDeskRef((await params).ref);
  return { title: ref?.kind === "shop" ? ref.number : "Custom Order" };
}

export default async function FulfilmentOrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const access = await requirePage("fulfiller");
  const ref = parseDeskRef((await params).ref);
  if (!ref) notFound();
  return ref.kind === "shop" ? <ShopOrderPage number={ref.number} access={access} /> : <CustomOrderPage id={ref.id} access={access} />;
}
