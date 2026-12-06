import Icon from "@hackclub/icons";
import Link from "next/link";
import { glyphStyle } from "./glyphs";
import type { NavItem } from "./nav";
import { hasCount, onlyIf, type Counts } from "./railModel";

// A count says what it counts: the label is the tooltip and the words a screen reader hears.
function RailCount({ count, label }: { count?: number; label?: string }) {
  if (!hasCount(count)) return null;
  return (
    <>
      <span className="hc-nav-count" title={label} aria-hidden={onlyIf(Boolean(label), true)}>
        {count}
      </span>
      {label && <span className="sr-only">{label}</span>}
    </>
  );
}

function RailLink({ item, active, collapsed, counts, countLabels }: { item: NavItem; active: boolean; collapsed: boolean } & Counts) {
  return (
    <Link
      href={item.href}
      className="rv-rail-link"
      data-active={onlyIf(active, true)}
      aria-current={onlyIf(active, "page")}
      title={onlyIf(collapsed, item.label)}
    >
      <Icon glyph={item.glyph} size={20} style={glyphStyle(item.glyph)} aria-hidden />
      <span className="rv-rail-label">{item.label}</span>
      <RailCount count={counts[item.href]} label={countLabels[item.href]} />
    </Link>
  );
}

// What every link in the rail needs besides its own entry: the highlighted address, and whether the rail shows icons only.
export interface RailShared extends Counts {
  active: string | null;
  collapsed: boolean;
}

function RailItem({ item, active, ...rest }: { item: NavItem } & RailShared) {
  return (
    <li>
      <RailLink item={item} active={item.href === active} {...rest} />
    </li>
  );
}

export function RailList({ items, id, ...shared }: { items: NavItem[]; id?: string } & RailShared) {
  return (
    <ul id={id} className="rv-rail-list">
      {items.map((item) => (
        <RailItem key={item.href} item={item} {...shared} />
      ))}
    </ul>
  );
}
