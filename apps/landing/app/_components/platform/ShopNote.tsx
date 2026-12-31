import type { ReactNode } from "react";
import "./shop.css";

// A standing notice in one quiet line: a small tag and a sentence. Phrasing content only, so it fits in a page header's lead.
export function ShopNote({ tag, tone = "warning", children }: Readonly<{ tag: string; tone?: "warning" | "success"; children: ReactNode }>) {
  return (
    <span className="pf-shop-note" data-tone={tone}>
      <b className="pf-shop-note-tag">{tag}</b> <span>{children}</span>
    </span>
  );
}
