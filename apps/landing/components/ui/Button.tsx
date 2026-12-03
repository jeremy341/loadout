import Link from "next/link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";
import "./button.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "lg";

type Common = {
  // primary: the one main action of a group. secondary (default), ghost for quiet actions, danger for destructive ones.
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

// The one button of the participant platform. Without `href` it is a <button> (type "button" unless you say submit); with `href`
// it is a link that looks the same. The control is always at least 44px tall. At most one primary per action group (ActionBar
// checks this in development). A disabled or loading link has no address and is announced as disabled; a disabled or loading
// <button> uses the native disabled state.
export function Button(props: Readonly<ButtonProps>) {
  const { variant = "secondary", size = "md", loading = false, loadingLabel, className, children, ...rest } = props;
  const classes = cx("ui-btn", className);
  const label = loading && loadingLabel ? loadingLabel : children;
  const data = { "data-variant": variant, "data-size": size, "data-loading": loading || undefined };

  if (props.href !== undefined) {
    const { href, disabled, scroll, ...anchor } = rest as Omit<ButtonAsLink, keyof Common | "className" | "children">;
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
    const rel = anchor.target === "_blank" ? [anchor.rel, "noopener", "noreferrer"].filter(Boolean).join(" ") : anchor.rel;
    return (
      <a {...anchor} {...data} className={classes} href={href} rel={rel}>
        {label}
      </a>
    );
  }

  const { type = "button", disabled, ...button } = rest as Omit<ButtonAsButton, keyof Common | "className" | "children">;
  return (
    <button {...button} {...data} className={classes} type={type} disabled={disabled || loading} aria-busy={loading || undefined}>
      {label}
    </button>
  );
}
