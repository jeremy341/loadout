import { useId, type ReactNode } from "react";

// One part of the Edit page: its name on the left, its controls on the right, a rule above. No paper: these are settings, not objects.
export function EditSection({ title, note, tone, children }: Readonly<{ title: string; note?: ReactNode; tone?: "error"; children: ReactNode }>) {
  const id = useId();
  return (
    <section className="pf-edit-part" data-tone={tone} aria-labelledby={id}>
      <div>
        <h2 id={id}>{title}</h2>
        {note}
      </div>
      <div className="pf-edit-body">{children}</div>
    </section>
  );
}
