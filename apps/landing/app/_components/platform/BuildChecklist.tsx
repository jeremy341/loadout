import Image from "next/image";
import { STATE_WORDS, type ChecklistItem } from "@/lib/platform/build-checklist";

// A plain list of what the build check looks at. Every line says its state in words, so a tick never stands alone: a met item gets the
// pixel tick, anything else gets only the word ("Not yet" is a to do, not an error, so it has no cross).
export function BuildChecklist({ items, label }: Readonly<{ items: readonly ChecklistItem[]; label: string }>) {
  return (
    <ul className="pf-z-checks pf-wiz-checks" aria-label={label}>
      {items.map((item) => (
        <li key={item.id} data-state={item.state} data-check={item.id}>
          <span className="pf-wiz-check-mark" aria-hidden="true">
            {item.state === "done" ? <Image className="pf-z-icon" src="/loadout/sprites/check.png" alt="" width={32} height={32} unoptimized /> : null}
          </span>
          <span className="pf-wiz-check-label">{item.label}</span>
          <span className="pf-sr">: </span>
          <span className="pf-wiz-check-state">{STATE_WORDS[item.state]}</span>
        </li>
      ))}
    </ul>
  );
}
