import Image from "next/image";
import type { ReactNode } from "react";
import { cx } from "./cx";
import { Orbit } from "./Orbit";
import "./empty-state.css";

// The one empty state of the participant platform: a dashed slot (the empty place something will fill) with a plain sentence, an optional title and one optional
// action (a link or a button). It says what is missing and what to do next. It is never an apology and never shows a number.
// `icon` names a sprite in public/loadout/sprites ("wrench"). It is decoration only.
export function EmptyState({ title, icon, children, action, className }: Readonly<{ title?: string; icon?: string; children: ReactNode; action?: ReactNode; className?: string }>) {
  const extra = className?.split(" ").filter((name) => name && name !== "pf-slot").join(" ");
  return (
    <div className={cx("pf-empty pf-slot", extra)}>
      <Orbit />
      {icon ? <Image className="pf-z-icon pf-z-ornament" data-size="lg" src={`/loadout/sprites/${icon}.png`} alt="" width={32} height={32} unoptimized /> : null}
      {title ? <h3>{title}</h3> : null}
      <p>{children}</p>
      {action ? <p className="pf-empty-action">{action}</p> : null}
    </div>
  );
}
