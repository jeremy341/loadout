import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";
import "./button.css";

export type ButtonVariant = "primary" | "secondary" | "text" | "ghost" | "danger" | "tag";
export type ButtonSize = "md" | "lg";

type Common = {
  // primary: the one main action of a group. secondary (default), text for an underlined action with no box, ghost for quiet
  // actions that underline on hover only (toolbars, arrows), danger for destructive ones, tag for a small "see more" link that goes
  // somewhere else ("All news"): a torn slip with an arrow, quieter than the boxed buttons.
  variant?: ButtonVariant;
  size?: ButtonSize;
  // True while the action runs: the button says `loadingLabel` (when given), is announced as busy and cannot be pressed twice.
  loading?: boolean;
  loadingLabel?: string;
  children?: ReactNode;
};

export type ButtonAsButton = Common & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { href?: undefined };
// `scroll={false}` is the Next.js link option for a paging or filter link that should keep the reader where they are; it only applies to internal addresses.
export type ButtonAsLink = Common & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "href"> & { href: string; disabled?: boolean; scroll?: boolean };
export type ButtonProps = ButtonAsButton | ButtonAsLink;

const isInternal = (href: string) => href.startsWith("/") || href.startsWith("#");

// What both forms of the button draw: the shared look, the words to show and whether an action is running.
type Look = { data: Record<string, string | boolean | undefined>; classes: string; label: ReactNode; loading: boolean };

function safeRel(rel: string | undefined, target: string | undefined) {
  return target === "_blank" ? [rel, "noopener", "noreferrer"].filter(Boolean).join(" ") : rel;
}

function LinkButton({ rest, look }: Readonly<{ rest: Omit<ButtonAsLink, keyof Common | "className" | "children">; look: Look }>) {
  const { href, disabled, scroll, ...anchor } = rest;
  const { data, classes, label, loading } = look;
  if (disabled || loading) {
    return (
      <a {...anchor} {...data} className={classes} role="link" aria-disabled="true" aria-busy={loading || undefined}>
        {label}
      </a>
    );
  }
  if (isInternal(href)) {
    return (
      <Link {...anchor} {...data} className={classes} href={href} scroll={scroll}>
        {label}
      </Link>
    );
  }
  return (
    <a {...anchor} {...data} className={classes} href={href} rel={safeRel(anchor.rel, anchor.target)}>
      {label}
    </a>
  );
}

function ActionButton({ rest, look }: Readonly<{ rest: Omit<ButtonAsButton, keyof Common | "className" | "children">; look: Look }>) {
  const { type = "button", disabled, ...button } = rest;
  const { data, classes, label, loading } = look;
  return (
    <button {...button} {...data} className={classes} type={type} disabled={disabled || loading} aria-busy={loading || undefined}>
      {label}
    </button>
  );
}

function shownLabel(loading: boolean, loadingLabel: string | undefined, children: ReactNode) {
  if (!loading) return children;
  return loadingLabel ? loadingLabel : children;
}

// The one button of the participant platform. Without `href` it is a <button> (type "button" unless you say submit); with `href`
// it is a link that looks the same. The control is always at least 44px tall. At most one primary per action group (ActionBar
// checks this in development). A disabled or loading link has no address and is announced as disabled; a disabled or loading
// <button> uses the native disabled state.
export function Button(props: Readonly<ButtonProps>) {
  const { variant = "secondary", size = "md", loading = false, loadingLabel, className, children, ...rest } = props;
  const look: Look = {
    classes: cx("ui-btn", className),
    label: shownLabel(loading, loadingLabel, children),
    data: { "data-variant": variant, "data-size": size, "data-loading": loading || undefined },
    loading,
  };
  if (props.href !== undefined) return <LinkButton rest={rest as Omit<ButtonAsLink, keyof Common | "className" | "children">} look={look} />;
  return <ActionButton rest={rest as Omit<ButtonAsButton, keyof Common | "className" | "children">} look={look} />;
}

export type ToggleButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label" | "aria-pressed"> & {
  // The accessible name. It stays the same in both states; aria-pressed says whether it is on.
  label: string;
  pressed: boolean;
  // The glyph while off, and while on. Give a different shape for on (a filled star for an outline one), so the state does not
  // rest on colour. Both are hidden from assistive technology.
  icon: ReactNode;
  pressedIcon?: ReactNode;
  size?: ButtonSize;
};

// A square glyph button that stays on or off (save, pin). The caller owns the state. While an action is in flight pass
// aria-disabled rather than disabled, so focus stays on the button, and ignore the press in onClick.
export function ToggleButton({ label, pressed, icon, pressedIcon, size = "md", className, type = "button", ...rest }: Readonly<ToggleButtonProps>) {
  return (
    <button {...rest} type={type} className={cx("ui-btn ui-btn-icon ui-btn-toggle", className)} data-variant="toggle" data-size={size} aria-label={label} aria-pressed={pressed}>
      <span className="ui-btn-glyph" aria-hidden="true">{pressed ? (pressedIcon ?? icon) : icon}</span>
    </button>
  );
}
