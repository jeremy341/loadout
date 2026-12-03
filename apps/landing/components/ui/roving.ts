// Arrow-key movement for a row of tabs, segments or links. Pure, so it is unit-tested without a browser.
// Left and Right (Up and Down for a vertical list) wrap around; Home and End jump to the ends. Anything else returns null.
export function nextIndex(key: string, current: number, count: number, vertical = false): number | null {
  if (count <= 0) return null;
  const forward = vertical ? "ArrowDown" : "ArrowRight";
  const back = vertical ? "ArrowUp" : "ArrowLeft";
  if (key === forward) return (current + 1) % count;
  if (key === back) return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
