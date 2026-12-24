import Link from "next/link";
import { requirePage } from "@/reviewer-dash/lib/guard";
import NotAvailableYet from "@/reviewer-dash/app/_ui/NotAvailableYet";
import { Callout, DescriptionList, EmptyState, PageHeader, formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { airbridgePreview } from "@/lib/platform/airbridge-preview";
import { databaseConfigured } from "@/lib/platform/db";
import "@/reviewer-dash/app/_ui/stacked-table.css";
import "../desk.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Airbridge preview" };

const BACK = (
  <Link href="/fulfillment" className="hc-link fd-back">
    ← All orders
  </Link>
);

// Read-only diagnostics for fulfilment staff: what the database holds, with no action and no call to Airbridge.
export default async function AirbridgePreviewPage() {
  await requirePage("fulfiller");
  const header = <PageHeader title="Airbridge preview" description="Read-only. Nothing here changes eligibility, orders or payouts." />;

  if (!databaseConfigured()) {
    return (
      <div className="fd-page">
        {BACK}
        {header}
        <NotAvailableYet>The database is not connected here.</NotAvailableYet>
      </div>
    );
  }

  const view = await airbridgePreview();
  return (
    <div className="fd-page">
      {BACK}
      {header}
      <Callout tone="info">
        <strong>Not connected.</strong> {view.connection.message}
      </Callout>

      <section className="fd-panel" aria-labelledby="fd-air-sync-title">
        <h2 id="fd-air-sync-title" className="hc-heading text-base">Synchronisation</h2>
        <DescriptionList
          items={[
            ["Airbridge", "Not connected"],
            ["Stored records", view.total.toLocaleString("en-GB")],
            ["Never verified", view.unverified.toLocaleString("en-GB")],
            ["Last attempt", view.lastAttempt ? formatDateTime(view.lastAttempt) : "None recorded"],
          ]}
        />
      </section>

      <section className="fd-panel" aria-labelledby="fd-air-rows-title">
        <h2 id="fd-air-rows-title" className="hc-heading text-base">Stored checks</h2>
        {view.rows.length === 0 ? (
          <EmptyState title="No Airbridge checks stored." icon="list">
            Nothing writes them while Airbridge is not connected.
          </EmptyState>
        ) : (
          <>
            <p className="hc-caption">
              Never verified first, then the oldest attempt. Showing {view.rows.length.toLocaleString("en-GB")} of {view.total.toLocaleString("en-GB")}.
            </p>
            <div className="stk">
              <div className="hc-table-wrap" role="region" aria-labelledby="fd-air-rows-title" tabIndex={0}>
                <table className="hc-table">
                  <thead>
                    <tr>
                      <th scope="col">Project</th>
                      <th scope="col">Unified ID</th>
                      <th scope="col">Programme</th>
                      <th scope="col">State</th>
                      <th scope="col">Hours</th>
                      <th scope="col">Attempted</th>
                      <th scope="col">Verified</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map((row) => (
                      <tr key={row.projectNumber}>
                        <td className="tabular-nums">
                          {row.repository && /^https?:\/\//i.test(row.repository) ? (
                            <a href={row.repository} className="hc-link" target="_blank" rel="noopener noreferrer">{row.projectNumber}</a>
                          ) : (
                            row.projectNumber
                          )}
                        </td>
                        <td className="font-mono" data-label="Unified ID">{row.unifiedId}</td>
                        <td data-label="Programme">{row.program}</td>
                        <td data-label="State">{row.state}</td>
                        <td className="tabular-nums" data-label="Hours">{row.hours ?? <span className="hc-muted">None</span>}</td>
                        <td className="tabular-nums" data-label="Attempted">{formatDateTime(row.attemptedAt)}</td>
                        <td className="tabular-nums" data-label="Verified">{row.verifiedAt ? formatDateTime(row.verifiedAt) : <span className="hc-muted">Never</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
