// Splits a day's labelled lines into model-sized parts, and picks at most four of them spread evenly across the day (W2.6).
// A part is about SUMMARY_CHUNK_CHARS characters of whole, consecutive lines. When the day has more parts than the model may read, the
// first and last parts are kept, with the others spaced between them, and the caller says the summary covers part of the day.
// API: chunkLines(lines, size?) -> string[][], pickParts(parts, max?) -> { parts, sampled }, SUMMARY_CHUNK_CHARS, SUMMARY_MAX_PARTS.
export const SUMMARY_CHUNK_CHARS = 6000;
export const SUMMARY_MAX_PARTS = 4;

// Whole lines packed in order. A new part starts when the next line would take the current one past the size.
export function chunkLines(lines: readonly string[], size: number = SUMMARY_CHUNK_CHARS): string[][] {
  const parts: string[][] = [];
  let current: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (current.length > 0 && used + line.length > size) {
      parts.push(current);
      current = [];
      used = 0;
    }
    current.push(line);
    used += line.length;
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

// Every part when there are at most max. Otherwise max parts at evenly spaced positions, first and last included, in day order.
export function pickParts(parts: readonly string[][], max: number = SUMMARY_MAX_PARTS): { parts: string[][]; sampled: boolean } {
  if (parts.length <= max) return { parts: parts.map((part) => [...part]), sampled: false };
  const step = max > 1 ? (parts.length - 1) / (max - 1) : 0;
  const indexes = [...new Set(Array.from({ length: max }, (_, i) => Math.round(i * step)))];
  return { parts: indexes.flatMap((index) => (parts[index] ? [parts[index]] : [])), sampled: true };
}
