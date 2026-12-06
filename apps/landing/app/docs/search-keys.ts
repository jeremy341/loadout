// Arrow-key movement through the search results. Returns the result to focus, -1 for the search field, or null when the key
// is not a movement key and should keep its normal behaviour. The list does not wrap: the last result stays the last.
export function nextResultIndex(key: string, current: number, count: number): number | null {
  if (key === 'ArrowDown') return Math.min(current + 1, count - 1);
  if (key === 'ArrowUp') return current - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
