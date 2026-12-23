import SlidingPill from "@/reviewer-dash/app/_ui/SlidingPill";
import Link from "next/link";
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
  readOnlyNote = true,
}: {
  active: typeof tools[number][0];
  description: string;
  readOnlyNote?: boolean;
}) {
  return (
    <div>
      <PageHeader title="Review settings" />
      <nav className="hc-tabs hc-tabs-fill hc-tabs-wrap mb-3" aria-label="Review settings">
        <SlidingPill id="review-settings" />
        {tools.map(([key, label]) => (
          <Link key={key} href={`/review/${key}`} aria-current={key === active ? "page" : undefined} className="hc-tab">
            {label}
          </Link>
        ))}
      </nav>
      <p className="hc-caption text-sm">
        {description}{readOnlyNote && " Controls on this page are read-only during staging."}
      </p>
    </div>
  );
}
