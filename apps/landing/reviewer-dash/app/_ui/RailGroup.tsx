import Icon from "@hackclub/icons";
import { glyphStyle } from "./glyphs";
import type { NavGroup } from "./nav";
import { RailList, type RailShared } from "./RailLink";
import { groupCount } from "./railModel";

interface Status {
  here: boolean;
  total: number;
}

function HeadMarks({ here, total }: Status) {
  return (
    <>
      {here && <span className="rv-rail-dot" aria-hidden />}
      {total > 0 && (
        <span className="hc-nav-count" aria-hidden>
          {total}
        </span>
      )}
    </>
  );
}

function HeadSpeech({ here, total }: Status) {
  return (
    <>
      {here && <span className="sr-only">contains the current page</span>}
      {total > 0 && <span className="sr-only">{total} waiting</span>}
    </>
  );
}

// A closed group still says that it holds the page and how many items are waiting inside it.
function HeadStatus({ expanded, ...status }: Status & { expanded: boolean }) {
  if (expanded) return null;
  return (
    <>
      <HeadMarks {...status} />
      <HeadSpeech {...status} />
    </>
  );
}

export function RailGroup({ group, expanded, here, onToggle, ...shared }: { group: NavGroup; expanded: boolean; here: boolean; onToggle: (id: string) => void } & RailShared) {
  const listId = `rv-group-${group.id}`;
  return (
    <div className="rv-rail-group" data-open={String(expanded)}>
      <button type="button" className="rv-rail-head" aria-expanded={expanded} aria-controls={listId} onClick={() => onToggle(group.id)}>
        <Icon glyph={group.glyph} size={20} style={glyphStyle(group.glyph)} aria-hidden />
        <span className="rv-rail-label">{group.label}</span>
        <HeadStatus expanded={expanded} here={here} total={groupCount(group, shared.counts)} />
        <Icon glyph="down-caret" size={16} className="rv-rail-caret" aria-hidden />
      </button>
      {/* Folded groups stay in the page so they can slide; inert keeps them out of the keyboard and screen-reader order. */}
      <div className="rv-rail-reveal" inert={!expanded && !shared.collapsed}>
        <div className="rv-rail-clip">
          <RailList items={group.items} id={listId} {...shared} />
        </div>
      </div>
    </div>
  );
}
