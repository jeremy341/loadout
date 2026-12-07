// Level lookup reports only explicitly published milestones, never interpolated thresholds.
export function levelTarget(input: { level: number; milestones: Partial<Record<15 | 18 | 20, number>> }): number | null {
  return input.level === 15 || input.level === 18 || input.level === 20 ? input.milestones[input.level] ?? null : null;
}
