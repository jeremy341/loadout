import { cx } from "./cx";
import { STATUSES, type StatusKey } from "./statuses";
import "./status.css";

// One small square tag for a real state. The word is the signal; the colour (a semantic token) only repeats it, so it reads in
// forced colors and for colour-blind people. The set is closed (statuses.ts): a key that is not in it does not type-check.
export function Status({ status, className }: Readonly<{ status: StatusKey; className?: string }>) {
  const { label, tone } = STATUSES[status];
  return (
    <span className={cx("ui-status", className)} data-status={status} data-tone={tone}>
      {label}
    </span>
  );
}
