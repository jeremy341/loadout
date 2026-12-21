import type { ReactNode } from "react";
import { TextLink } from "@/reviewer-dash/app/_ui/ui";

// A builder's name on the Moderation pages. The builder page (/players) is an owner's, so a moderator sees the name without a link
// instead of a link that would only send them back to their landing page.
export function BuilderName({ id, linked, children }: { id: string; linked: boolean; children: ReactNode }) {
  if (!linked) return <span className="font-bold">{children}</span>;
  return (
    <TextLink href={`/players/${id}`} className="font-bold">
      {children}
    </TextLink>
  );
}
