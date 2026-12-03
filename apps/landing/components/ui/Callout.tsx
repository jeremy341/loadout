import type { ReactNode } from "react";
import { cx } from "./cx";
import "./callout.css";

export type CalloutTone = "info" | "warning" | "error" | "success";

const TONE_LABEL: Record<CalloutTone, string> = { info: "Note", warning: "Warning", error: "Error", success: "Done" };

type Props = {
  tone?: CalloutTone;
  // An optional short heading. Without it the tone word ("Warning") still leads, so colour is never the only signal.
  title?: string;
  // Announce it when it appears: errors interrupt (role="alert"), the other tones are polite (role="status"). Leave it off for a
  // callout that is part of the page when it loads.
  live?: boolean;
  className?: string;
  children: ReactNode;
};

// A short message about the state of the page or a form: one tone, one or two sentences, an optional action inside. It replaces
// the ad-hoc banners. It is a block with a rule on its left edge, not a box inside a box.
export function Callout({ tone = "info", title, live = false, className, children }: Readonly<Props>) {
  const role = live ? (tone === "error" ? "alert" : "status") : undefined;
  return (
    <div className={cx("ui-callout", className)} data-tone={tone} role={role}>
      <p className="ui-callout-title">{title ?? TONE_LABEL[tone]}</p>
      <div className="ui-callout-body">{children}</div>
    </div>
  );
}
