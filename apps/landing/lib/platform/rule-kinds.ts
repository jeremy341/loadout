// The LOADOUT rules a report or a violation is filed under (the owner's list). On its own so a client form can list them:
// moderation-rules.ts, which re-exports them, imports node:crypto.
export const RULE_KINDS = ["Kindness", "Own work", "Safety", "Privacy", "Fair play", "Other"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
