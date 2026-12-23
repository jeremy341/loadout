import { usePathname, useSearchParams } from "next/navigation";
import { activeNavHref, type NavModel } from "./nav";
import { RailGroup } from "./RailGroup";
import { RailList } from "./RailLink";
import { groupHolding, type Counts } from "./railModel";
import { onRailKeyDown } from "./railKeys";
import SlidingPill from "./SlidingPill";
import { useOpenGroups } from "./useOpenGroups";

// The rail's contents. The docked rail and the drawer both render this; `collapsed` is true only for the docked icon rail.
export function RailNav({ nav, collapsed, label, counts, countLabels }: { nav: NavModel; collapsed: boolean; label: string } & Counts) {
  const pathname = usePathname();
  const search = useSearchParams();
  const active = activeNavHref(pathname, nav, search);
  const activeGroup = groupHolding(nav, active);
  const { open, toggle } = useOpenGroups(activeGroup);
  const shared = { active, collapsed, counts, countLabels };
  return (
    <nav aria-label={label} className="rv-rail-nav" onKeyDown={onRailKeyDown}>
      <SlidingPill id={`rail-${label}`} items="a.rv-rail-link" selected='a[aria-current="page"]' className="rv-rail-pill" />
      <RailList items={nav.primary} {...shared} />
      {nav.groups.map((group) => (
        <RailGroup key={group.id} group={group} expanded={open[group.id] === true} here={activeGroup === group.id} onToggle={toggle} {...shared} />
      ))}
    </nav>
  );
}
