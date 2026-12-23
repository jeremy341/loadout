import { Bar, CardSkeleton } from "@/reviewer-dash/app/_components/Loading";
import { Card } from "@/reviewer-dash/app/_ui/ui";
import "@/reviewer-dash/app/_ui/review-desk.css";

// Shown while the review page's database reads run. Optional evidence
// sections settle behind their own Suspense boundaries after the first paint.
export default function Loading() {
  return (
    <div className="hc-review rv-page-full rv-desk flex flex-col gap-6" aria-busy="true">
      <span className="sr-only" role="status">Loading…</span>
      <Bar w="120px" />
      <div className="hc-review-split">
        <div className="rv-desk-main flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-3">
            <Bar w="260px" />
            <span className="block h-8 w-2/3 animate-pulse rounded bg-[var(--sunken)]" />
            <Bar w="200px" />
          </div>
          <span className="block h-56 w-full animate-pulse rounded-lg bg-[var(--sunken)]" />
          <CardSkeleton lines={4} />
          <CardSkeleton lines={3} />
        </div>
        <div className="rv-desk-panel flex flex-col gap-4">
          <Card padding="compact">
            <Bar w="100%" />
          </Card>
          <CardSkeleton lines={6} />
        </div>
      </div>
    </div>
  );
}
