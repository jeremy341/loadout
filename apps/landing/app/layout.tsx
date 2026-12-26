import type { Metadata } from "next";
import type { CSSProperties } from "react";
import localFont from "next/font/local";
import { JetBrains_Mono } from "next/font/google";
import "./loadout.css";
import "./dot-font.css";
import "./home.css";
import "./home-zine.css";
import "./rock-bottom.css";
import "./depth-dark.css";
import "./cursor.css";
import "./cursor-palettes.css";
import "./mole.css";
import "./docs.css";
import "./motion.css";
import "./mine-entrance.css";
import "./semantics.css";
import "./accessibility.css";
import "./color-vision.css";
import "./decoration-preferences.css";
import "./preference-layout.css";
import "./_components/platform/platform.css";
import { MotionPreference } from "./_components/motion-preference";
import { DisplayPreferencesEffects } from "./_components/display-preferences";
import { AccessibilityProvider } from "./_components/Accessibility";
import { SmoothScroll } from "./_components/SmoothScroll";
import { DocsOriginTracker } from "./docs/docs-origin";
import { CreationEffectHost } from "@/components/effects/creation/CreationEffectHost";
import { siteConfig } from "./site-config";
import { PRE_PAINT_SCRIPT } from "./_components/entrance-script";

const display = localFont({ src: "../public/fonts/Jersey10-Regular.ttf", variable: "--font-display", display: "swap" });
const pixel = localFont({ src: "../public/fonts/PixelifySans.ttf", variable: "--font-pixel-base", weight: "400 700", display: "swap" });
const mono = localFont({ src: [
  { path: "../public/fonts/IBMPlexMono-Regular.woff2", weight: "400" },
  { path: "../public/fonts/IBMPlexMono-SemiBold.woff2", weight: "600" },
], variable: "--font-ui", display: "swap" });
// The pixel face draws a 2, a 5 and an 8 almost alike, so every digit in it comes from IBM Plex Mono instead: the range below leaves
// the letters, the dollar sign and the rest in the pixel face. It is the same two files as --font-ui, built under the same address,
// so they are downloaded once. Only the digit face itself goes into --font-digits: the metric fallback that next/font adds has no
// range and would take the letters too.
const digits = localFont({ src: [
  { path: "../public/fonts/IBMPlexMono-Regular.woff2", weight: "100 500" },
  { path: "../public/fonts/IBMPlexMono-SemiBold.woff2", weight: "600 900" },
], declarations: [{ prop: "unicode-range", value: "U+0030-0039" }], display: "swap" });
const digitsFace = { "--font-digits": digits.style.fontFamily.split(",")[0] } as CSSProperties;
// The small-label face, DotGothic16, is in dot-font.css. The ASCII art is decoration, so its face is not fetched ahead of the page.
const artMono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono-art", display: "swap", preload: false });

export const metadata: Metadata = {
  title: siteConfig.title,
  description: siteConfig.description,
  metadataBase: new URL(siteConfig.metadataOrigin),
  robots: { index: siteConfig.allowIndexing, follow: siteConfig.allowIndexing },
  openGraph: {
    title: siteConfig.title,
    description: siteConfig.description,
    type: "website",
    locale: "en_US",
    siteName: "LOADOUT",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" data-motion-paused="true" suppressHydrationWarning style={digitsFace} className={`${display.variable} ${pixel.variable} ${mono.variable} ${artMono.variable}`}>
    <head><script dangerouslySetInnerHTML={{ __html: PRE_PAINT_SCRIPT }} /></head>
    <body><AccessibilityProvider><DisplayPreferencesEffects /><MotionPreference /><DocsOriginTracker /><SmoothScroll>{children}</SmoothScroll><CreationEffectHost /></AccessibilityProvider></body>
  </html>;
}
