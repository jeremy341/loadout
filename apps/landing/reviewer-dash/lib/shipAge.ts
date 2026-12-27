// The date the age rules count from: the first ship, not the latest re-ship. A sample row without one falls back to shipped_at.
export function ageShipDate(project: { first_shipped_at?: string | null; shipped_at?: string | null }): string | null {
  return project.first_shipped_at ?? project.shipped_at ?? null;
}
