import { Skeleton } from "@/components/ui/Skeleton";
import "./page-skeleton.css";

// What a page shows while its data loads: a title-sized line, one line of text, then the sheets. It has no heading of its own, so the
// page's one h1 arrives with the page.
export function PageSkeleton({ label, blocks }: Readonly<{ label: string; blocks: number }>) {
  return (
    <div className="pf-page-skel" aria-busy="true">
      <Skeleton shape="row" count={2} label={label} />
      <Skeleton shape="block" count={blocks} />
    </div>
  );
}
