// What Program stats shows when there is nothing to draw: one empty state for a whole tab, or one line naming the sections left out.
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { StatRange } from "@/lib/platform/program-stats";
import { MIN_GROUP } from "@/lib/platform/program-track-stats";
import { buttonClass, Card, Icon } from "@/reviewer-dash/app/_ui/ui";
import { rangeLabel } from "../charts/tips";

type Picked = Pick<StatRange, "days" | "from" | "to" | "custom">;

export const rangeHref = (range: Picked, tab: string) => `/program-stats?${range.custom ? `from=${range.from}&to=${range.to}` : `days=${range.days}`}${tab === "overview" ? "" : `&tab=${tab}`}`;

/** The longer presets worth trying: a preset inside an empty range would be empty too. */
export const widerDays = (range: Picked) => [30, 90].filter((days) => range.custom || days > range.days);

const period = (range: StatRange) => {
  if (range.custom) return rangeLabel(range.from, range.to, range.clock.toISOString().slice(0, 4));
  return range.days === 1 ? "today" : `the last ${range.days} days`;
};

/** The whole tab has nothing in the range. `withheld`: there is activity, from too few builders to show. */
export function NoData({ range, tab, line, withheld = false }: { range: StatRange; tab: string; line: string; withheld?: boolean }) {
  const wider = widerDays(range);
  return (
    <Card>
      <div className="hc-empty">
        <span className="hc-empty-icon">
          <Icon glyph="history" size={32} />
        </span>
        <h2 className="hc-empty-title">
          {withheld ? "Too few builders to show" : "Nothing to show for"} {period(range)}
        </h2>
        <p className="hc-empty-body">{withheld ? `Figures need at least ${MIN_GROUP} builders.` : line}</p>
        {wider.length > 0 && (
          <p className="ps-emptylinks">
            {wider.map((days) => (
              <Link key={days} href={rangeHref({ days, from: "", to: "", custom: false }, tab)} className={buttonClass("outline", "sm")}>
                Show {days} days
              </Link>
            ))}
          </p>
        )}
      </div>
    </Card>
  );
}

/** One section of a tab. `empty` sections are left out; `withheld` says the group was too small rather than that nothing happened. */
export type Section = { name: string; empty: boolean; withheld?: boolean; card: ReactNode };

/** The sections with something to show. Cards stretch to fill their row, so leaving one out leaves no hole. */
export function Grid({ className, title, sections }: { className: string; title?: string; sections: Section[] }) {
  const shown = sections.filter((section) => !section.empty);
  if (shown.length === 0) return null;
  return (
    <>
      {title && <h2 className="hc-eyebrow">{title}</h2>}
      <div className={className}>
        {shown.map((section) => (
          <Fragment key={section.name}>{section.card}</Fragment>
        ))}
      </div>
    </>
  );
}

/** The key to the markers on the time charts, shown when the range has any. */
export function MarkerNote({ shown }: { shown: boolean }) {
  return shown ? <p className="hc-caption ps-note">Chart markers: E event, N news. They coincided with that period; they do not show a cause.</p> : null;
}

/** What the grids left out, in a line each. */
export function Missing({ sections }: { sections: Section[] }) {
  const left = sections.filter((section) => section.empty);
  const names = (withheld: boolean) => left.filter((section) => !!section.withheld === withheld).map((section) => section.name);
  const none = names(false);
  const small = names(true);
  if (left.length === 0) return null;
  return (
    <div className="ps-missing hc-caption">
      {none.length > 0 && <p>Nothing to show yet: {none.join(", ")}.</p>}
      {small.length > 0 && (
        <p>
          Under {MIN_GROUP} builders, so not shown: {small.join(", ")}.
        </p>
      )}
    </div>
  );
}
