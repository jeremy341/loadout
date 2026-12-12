// Computes a price only when all required public percentages and limits are available.
export function calculatePrice(input: { baseOre: number; discountPercent: number | null; requisitionPercent: number | null; capPercent: number | null; minimumOre: number | null }): number | null {
  const { baseOre, discountPercent, requisitionPercent, capPercent, minimumOre } = input;
  if (discountPercent === null || requisitionPercent === null) return null;
  if (capPercent === null || minimumOre === null) return null;
  const req = baseOre >= minimumOre ? requisitionPercent : 0;
  return Math.round(baseOre * (1 - Math.min(capPercent, discountPercent + req) / 100));
}
