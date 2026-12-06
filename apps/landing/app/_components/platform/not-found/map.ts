import { ACCOUNT_MENU, SIDEBAR_LINKS, type NavItem } from "@/lib/platform/nav";

// The pure parts of the participant 404 (brief .ulpi/design/not-found-paper-v2.md): which places the map shows, how the trails
// run between them and how the address that was asked for is written out.

export type Place = NavItem & { note: string };

// The addresses come from the navigation, so a section that moves takes the map with it.
const NOTES: readonly (readonly [string, string])[] = [
  ["Projects", "Your builds and journals"],
  ["Explore", "What others are building"],
  ["Shop", "Items and expeditions"],
  ["Community", "The Era and events"],
  ["Ledger", "Ore earned and spent"],
  ["Profile", "Your tracks and activity"],
];

export const PLACES: readonly Place[] = NOTES.map(([label, note]) => {
  const item = [...SIDEBAR_LINKS, ...ACCOUNT_MENU].find((link) => link.label === label);
  if (!item) throw new Error(`The 404 map has no navigation link called ${label}.`);
  return { href: item.href, label, note };
});

// The map is two columns of equal width over rows of equal height, so the trails can be drawn in grid units without measuring the
// page: each column is 100 units wide and each row 100 units tall. A trunk runs down the middle and a branch reaches each place.
export const COLUMNS = 2;
export const ROWS = Math.ceil(PLACES.length / COLUMNS);
export const VIEW_BOX = `0 0 ${COLUMNS * 100} ${ROWS * 100}`;

const middle = (row: number) => row * 100 + 50;

// The piece of trunk that arrives at a row, bowed a little to one side so it reads as drawn by hand.
function trunk(row: number): string {
  const from = row === 0 ? 0 : middle(row - 1);
  const to = middle(row);
  return `M100 ${from} Q${row % 2 === 0 ? 104 : 96} ${(from + to) / 2} 100 ${to}`;
}

function branch(index: number): string {
  const y = middle(Math.floor(index / COLUMNS));
  const left = index % COLUMNS === 0;
  return `M100 ${y} Q${left ? 75 : 125} ${y + (left ? 7 : -7)} ${left ? 50 : 150} ${y}`;
}

// The trail from "You are here" to one place, in walking order.
export function routeTo(index: number): string[] {
  const row = Math.floor(index / COLUMNS);
  return [...Array.from({ length: row + 1 }, (_, step) => trunk(step)), branch(index)];
}

// Every piece of trail once.
export const ROADS: readonly string[] = [...new Set(PLACES.flatMap((_, index) => routeTo(index)))];

const MAX_PATH = 80;
// Control characters, format characters (zero width, direction overrides) and line separators could make the printed address read
// as something else. Built from a string because the build target predates property escapes in a literal.
const HIDDEN = new RegExp("[\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]", "gu");

// The address as a person would write it. React escapes it when it is printed.
export function displayPath(pathname: string): string {
  let text = pathname;
  try {
    text = decodeURIComponent(pathname);
  } catch {
    // A broken escape stays as it was typed.
  }
  const points = Array.from(text.replace(HIDDEN, ""));
  return points.length > MAX_PATH ? `${points.slice(0, MAX_PATH - 1).join("")}…` : points.join("");
}
