import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import Link from "next/link";
import DataScopeNote from "@/reviewer-dash/app/_ui/DataScopeNote";
import { PageHeader } from "@/reviewer-dash/app/_ui/ui";

const tools = [
  ["macros", "Macros"],
  ["fields", "Review fields"],
  ["pay", "Pay and perks"],
  ["age-exceptions", "Age exceptions"],
  ["erasure", "Erasure"],
] as const;

export function ReviewSettingsHeader({
  active,
  description,
}: {
  active: typeof tools[number][0];
  description: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <PageHeader title="Review settings" dataNote={false} />
        <nav className="hc-tabs hc-tabs-fill hc-tabs-wrap" aria-label="Review settings">
          <SlidingPill id="review-settings" />
          {tools.map(([key, label]) => (
            <Link key={key} href={`/review/${key}`} aria-current={key === active ? "page" : undefined} className="hc-tab">
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <p className="hc-caption text-sm">{description}</p>
      <DataScopeNote />
    </div>
  );
}
