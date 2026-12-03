import type { ReactNode } from "react";
import { cx } from "./cx";
import "./data.css";

// A list of facts: one label and its value per row (profile facts, the account, an order's details). Put DataRow inside DataList; the
// markup is a description list, so a screen reader announces each pair.
export function DataList({ className, children }: Readonly<{ className?: string; children: ReactNode }>) {
  return <dl className={cx("ui-data-list", className)}>{children}</dl>;
}

type RowProps = {
  label: ReactNode;
  // The value. Plain text or a link; numbers use the mono face through the `mono` flag.
  children: ReactNode;
  // A second, quieter line under the value.
  meta?: ReactNode;
  // One action for this row (a link or a ghost button).
  action?: ReactNode;
  mono?: boolean;
  className?: string;
};

// One row of a DataList: label on the left, value in the middle, an optional action at the end, a divider under it. Dividers, not boxes.
export function DataRow({ label, children, meta, action, mono = false, className }: Readonly<RowProps>) {
  return (
    <div className={cx("ui-data-row", className)}>
      <dt className="ui-data-label">{label}</dt>
      <dd className="ui-data-value" data-mono={mono || undefined}>
        {children}
        {meta ? <span className="ui-data-meta">{meta}</span> : null}
      </dd>
      {action ? <dd className="ui-data-action">{action}</dd> : null}
    </div>
  );
}

// One number or fact with its label, for a stats strip (a PageHeader `stats`, the top of the Ledger). Put Metric inside MetricStrip.
export function MetricStrip({ className, children }: Readonly<{ className?: string; children: ReactNode }>) {
  return <dl className={cx("ui-metrics", className)}>{children}</dl>;
}

export function Metric({ label, value, hint, className }: Readonly<{ label: ReactNode; value: ReactNode; hint?: ReactNode; className?: string }>) {
  return (
    <div className={cx("ui-metric", className)}>
      <dt className="ui-metric-label">{label}</dt>
      <dd className="ui-metric-value">{value}</dd>
      {hint ? <dd className="ui-metric-hint">{hint}</dd> : null}
    </div>
  );
}
