import { LinkTabs } from "@/reviewer-dash/app/_ui/ui";

// The Review log's two views of the same verdicts: what was checked, and the internal notes.
export function ReviewLogViews({ active }: { active: "checks" | "notes" }) {
  return (
    <LinkTabs
      active={active}
      tabs={[
        { key: "checks", label: "Checks", href: "/review/log" },
        { key: "notes", label: "Notes", href: "/review/audit" },
      ]}
    />
  );
}
