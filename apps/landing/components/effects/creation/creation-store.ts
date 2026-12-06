// The one project that was just created. The wizard writes it and the host in the root layout draws it, so the effect keeps
// playing while the app moves to the project page and never holds the navigation back.
export type Creation = Readonly<{ id: number; title: string }>;

let current: Creation | null = null;
let count = 0;
const listeners = new Set<() => void>();

const publish = () => listeners.forEach((listener) => listener());

export function showCreation(title: string): void {
  count += 1;
  current = { id: count, title: title.trim() || "untitled" };
  publish();
}

// Only the effect that is showing may clear itself: a late timer from an earlier one does nothing.
export function clearCreation(id: number): void {
  if (current?.id !== id) return;
  current = null;
  publish();
}

export const readCreation = (): Creation | null => current;

export function subscribeCreation(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
