const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["ore", "bolt", "bolts", "currency"], ["requisition", "requisitions", "ticket", "tickets"],
  ["level", "levels", "lv", "rank"], ["xp", "experience"], ["era", "eras", "season"],
  ["ship", "submission", "submit"], ["hours", "time", "tracking"], ["discount", "cheaper", "off"],
  ["track", "category", "field"], ["prize", "prizes", "shop", "catalog"],
];

export function expandTerms(query: string): string[] {
  const terms = new Set(query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  for (const group of SYNONYM_GROUPS) if (group.some((term) => terms.has(term))) for (const word of group) terms.add(word);
  return [...terms];
}

export function synonymMap(): Record<string, readonly string[]> {
  return Object.fromEntries(SYNONYM_GROUPS.flatMap((group) => group.map((term) => [term, group.filter((word) => word !== term)] as const)));
}
