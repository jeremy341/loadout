import { formatOrderDay } from "@/lib/platform/orders";

// "2 Oct 2026" in UTC, as on the Orders pages.
export function DayLabel({ value }: Readonly<{ value: Date }>) {
  const iso = value.toISOString();
  return <time className="pf-co-num" dateTime={iso}>{formatOrderDay(iso.slice(0, 10))}</time>;
}
