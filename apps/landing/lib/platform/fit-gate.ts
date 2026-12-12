export const FIT_GATE_OUTCOMES = [
  { value: "fits-loadout", label: "Fits LOADOUT" },
  { value: "clarification-requested", label: "Clarification requested" },
  { value: "partially-eligible-scope", label: "Partially eligible scope" },
  { value: "not-eligible", label: "Not eligible for LOADOUT" },
] as const;

export type FitGateOutcome = (typeof FIT_GATE_OUTCOMES)[number]["value"];

const outcomes: ReadonlySet<string> = new Set(FIT_GATE_OUTCOMES.map(({ value }) => value));

export function parseFitGateOutcome(raw: unknown): FitGateOutcome | null {
  return typeof raw === "string" && outcomes.has(raw) ? (raw as FitGateOutcome) : null;
}
