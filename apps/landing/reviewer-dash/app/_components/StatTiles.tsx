import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type GlyphName, type Tone } from "@/reviewer-dash/app/_ui/ui";

// A row of figures, each with its label. This is the valid-markup version of StatGrid and Stat in _ui/ui.tsx: those put a link (or a
// div) between the definition list and its dt and dd, which axe reports as definition-list and dlitem failures. Here the grid is a list,
// every tile is a list item, and each tile holds its own small definition list, so dt and dd are always direct children of a dl.
// The look is the shared one (hc-stat-grid, hc-card, hc-stat); a warning or danger tone draws its shape in front of the figure.

export function StatTiles({ children, label = "Totals" }: { children: ReactNode; label?: string }) {
  return (
    <ul className="hc-stat-grid list-none p-0" aria-label={label}>
      {children}
    </ul>
  );
}

export function StatTile({
  label,
  value,
  icon,
  tone,
  href,
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  icon?: GlyphName;
  tone?: Tone;
  href?: string;
  hint?: ReactNode;
}) {
  const figure = (
    <dl className="hc-stat m-0 flex flex-col gap-3" data-tone={tone}>
      <dt className="hc-eyebrow flex items-center gap-1">
        {icon && <Icon glyph={icon} size={18} />}
        {label}
      </dt>
      <dd className="hc-stat-value m-0">{typeof value === "number" ? value.toLocaleString("en-GB") : value}</dd>
      {hint && <dd className="hc-caption m-0 text-xs">{hint}</dd>}
    </dl>
  );
  return (
    <li className="flex">
      {href ? (
        <Link href={href} className="hc-card min-w-0 flex-1" data-variant="interactive" data-density="compact">
          {figure}
        </Link>
      ) : (
        <div className="hc-card min-w-0 flex-1" data-density="compact">
          {figure}
        </div>
      )}
    </li>
  );
}
