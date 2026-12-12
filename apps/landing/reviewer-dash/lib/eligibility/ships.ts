// Pixl's eligibility service reads Ships and Airbridge and caches the result. LOADOUT has no such service. Keep the upstream types
// used by the pure eligibility adapter, but no fake provider or refresh state.

export interface ShipsEntry {
  /** Cache verification instant (milliseconds), required for Airbridge sources. */
  checkedAt?: number;
  id: string;
  approvedAt: number | null;
  hours: number;
  codeUrl: string;
  repoKey: string | null;
  githubUsername: string;
  slackId: string | null;
  /** A previously known Otter identity became unverified: manual review required. */
  identityBlocked?: boolean;
}

export interface ShipsSnapshot {
  /** The selected source; never merge data from different approval sources. */
  source?: "ships" | "airbridge";
  fetchedAt: number;
  byId: Map<string, ShipsEntry>;
  ambiguousIds: Set<string>;
  invalidIds: Set<string>;
  byRepo: Map<string, ShipsEntry[]>;
  byGithub: Map<string, ShipsEntry[]>;
  totalReturned: number;
  pixlCount: number;
  invalidCount: number;
  duplicateCount: number;
  bytes: number;
  /** Airbridge-only state of the entire active Pixl staging cohort. */
  syncHealth?: { total: number; current: number; unsynced: number; stale: number; errors: number; identityReview: number };
}

export interface ShipsView {
  snapshot: ShipsSnapshot | null;
  fetchedAt: number | null;
  ageMs: number | null;
  fresh: boolean;
  error: string | null;
  lastAttemptAt: number | null;
  nextRetryAt: number | null;
}

export interface ShipsProvider {
  get(): Promise<ShipsView>;
  refresh(force?: boolean): Promise<void>;
  view(): ShipsView;
  ttlMs: number;
}
