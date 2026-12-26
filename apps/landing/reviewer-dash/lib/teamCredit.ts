// Each person's hours to credit and AI hours, as the verdict form holds them now, so the team table follows the boxes as they are
// typed. The form and the table sit in different columns, and only the form writes.
export type TeamCredit = Readonly<Record<string, { hours: number; ai: number }>>;

const store = new Map<number, TeamCredit>();
const listeners = new Set<() => void>();

export function publishTeamCredit(projectId: number, hours: TeamCredit): void {
  const before = store.get(projectId);
  if (before && JSON.stringify(before) === JSON.stringify(hours)) return;
  store.set(projectId, hours);
  for (const listener of listeners) listener();
}

export const readTeamCredit = (projectId: number): TeamCredit | undefined => store.get(projectId);

export function watchTeamCredit(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
