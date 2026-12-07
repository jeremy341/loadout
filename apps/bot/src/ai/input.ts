// Caps on what a person's words may add to a model request, so one long message cannot spend the shared daily budget.
// API: capText(text, max) -> text cut to max characters; fitLines(lines, budget, perLine) -> the newest lines that fit.
// The caps apply to model input only. The safeguarding screen runs on the full text before any cap.
export const QUESTION_MAX_CHARS = 1000;

export function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  // Do not leave half of a surrogate pair at the end.
  return (/[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut).trimEnd();
}

// Keeps the newest lines (the end of the array) while they fit in the budget, each cut to perLine first. Order is kept.
export function fitLines<T extends { text: string }>(lines: readonly T[], budget: number, perLine: number): T[] {
  const kept: T[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (!line) continue;
    const text = capText(line.text, Math.min(perLine, budget - used));
    if (text.length === 0) break;
    kept.unshift({ ...line, text });
    used += text.length;
  }
  return kept;
}
