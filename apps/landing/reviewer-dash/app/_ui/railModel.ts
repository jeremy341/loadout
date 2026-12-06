import type { NavGroup, NavModel } from "./nav";
import { readOpenGroups, writeOpenGroups } from "./RailState";

export interface Counts {
  counts: Record<string, number>;
  countLabels: Record<string, string>;
}

export type OpenGroups = Record<string, boolean>;

// An attribute that is present only when its condition holds.
export const onlyIf = <T>(condition: boolean, value: T): T | undefined => (condition ? value : undefined);

export const hasCount = (count: number | undefined): count is number => (count ?? 0) > 0;

export function groupCount(group: NavGroup, counts: Record<string, number>): number {
  return group.items.reduce((sum, item) => sum + (counts[item.href] ?? 0), 0);
}

// The id of the group that holds the link for the page being viewed, if any.
export function groupHolding(nav: NavModel, href: string | null): string | null {
  return nav.groups.find((group) => group.items.some((item) => item.href === href))?.id ?? null;
}

export const initialOpen = (activeGroup: string | null): OpenGroups => (activeGroup ? { [activeGroup]: true } : {});

// The remembered groups, under whatever this page view has already opened.
export const withRemembered = (current: OpenGroups): OpenGroups => ({ ...readOpenGroups(), ...current });

function remember(next: OpenGroups): OpenGroups {
  writeOpenGroups(next);
  return next;
}

// The group holding the page opens on arrival; a person can still close it afterwards.
export function withActive(current: OpenGroups, id: string): OpenGroups {
  if (current[id]) return current;
  return remember({ ...current, [id]: true });
}

export const toggled = (current: OpenGroups, id: string): OpenGroups => remember({ ...current, [id]: !current[id] });
