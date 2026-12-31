import type { ReactNode } from "react";
import "./settings-api.css";

// One setting: its name and a line about it on the left, the value or the control on the right (under it on a phone). Rows sit in one
// plate (SettingRows) with a rule between them.
export function SettingRow({ title, hint, tone, children }: Readonly<{ title: string; hint?: ReactNode; tone?: "danger"; children: ReactNode }>) {
  return (
    <li className="sa-set" data-tone={tone}>
      <div className="sa-set-name">
        <h3>{title}</h3>
        {hint ? <p className="sa-hint">{hint}</p> : null}
      </div>
      <div className="sa-set-body">{children}</div>
    </li>
  );
}

export function SettingRows({ className, children }: Readonly<{ className?: string; children: ReactNode }>) {
  return <ul className={`sa-sets pf-plate${className ? ` ${className}` : ""}`}>{children}</ul>;
}
