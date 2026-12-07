// The facts contract. Facts are program numbers and phrases read from the published docs (never from the platform's internal
// tables). modules/program implements FactsProvider; calculators and the output filter consume a snapshot.
import type { DocsCitation } from "./docs";

export type FactEntry = {
  value: number | string;
  // True when the docs call the value a draft or working value. Anything shown to a person carries the label.
  provisional: boolean;
  source: DocsCitation;
};

// One consistent read of the docs. Immutable: a refresh produces a new snapshot.
export interface Facts {
  // The DocsSource.version() this snapshot was read at.
  readonly version: string;
  get(key: string): FactEntry | undefined;
  // Keys the extractors could not find in the docs. Calculators refuse to guess them.
  missing(): readonly string[];
  // Every number the docs publish, for the output filter's unpublished-number rule.
  published(): PublishedFacts;
}

// The plain snapshot the filter takes as an argument (no promises, no provider).
export type PublishedFacts = {
  numbers: ReadonlySet<number>;
  // Published discount percentages, a subset of numbers kept apart because discount sentences have their own rule.
  discounts: ReadonlySet<number>;
};

export interface FactsProvider {
  // Re-reads when the docs version changed or the snapshot is older than the provider's TTL.
  current(): Promise<Facts>;
}

export const NO_PUBLISHED_FACTS: PublishedFacts = { numbers: new Set(), discounts: new Set() };
