// Program quantities allowed by the output filter.
// The plain snapshot the filter takes as an argument (no promises, no provider).
export type PublishedFacts = {
  numbers: ReadonlySet<number>;
  // Published discount percentages, a subset of numbers kept apart because discount sentences have their own rule.
  discounts: ReadonlySet<number>;
};

export const NO_PUBLISHED_FACTS: PublishedFacts = { numbers: new Set(), discounts: new Set() };
