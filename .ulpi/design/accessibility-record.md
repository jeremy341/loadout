# Accessibility record

**Status:** Area record, 15 Dec 2026. Written from the code on this base. It replaces the dated accessibility briefs (removed; see git history). Verification logs, owner correction rounds and agent ownership lists are history and stay in git.
**Binds to:** [DESIGN.md](DESIGN.md) and the [design system](../../docs/design/system/design-system.md) "Accessibility" section, which should carry the same standard (handoff to D3). [Field Zine theme](../../docs/design/system/ui-theme.md).
**Code:** `apps/landing/app/_components/Accessibility.tsx` (tab, dialog, full page), `apps/landing/app/_components/display-preferences.ts` (shared store), `apps/landing/app/accessibility.css`, `apps/landing/app/color-vision.css`, `apps/landing/e2e/accessibility.spec.ts`.

## Standard

WCAG 2.2 level AA, with the GOV.UK Design System as the reference for patterns: landmarks, headings, tables, links, focus and plain language.

No AA certification is claimed. Browser emulation is not a substitute for a screen reader, a real device or a human check (see Manual checks).

## Automated checks

`apps/landing/e2e/accessibility.spec.ts` runs axe with the WCAG 2.0, 2.1 and 2.2 AA rule sets on the public pages: the homepage, Docs and the 404 pages. It runs in light and dark, at 375px and 1440px, and fails on any violation.

The first run in October found 39 violations. All are fixed:

- The theme switch sat outside any landmark. It now sits in `main` on the homepage and in the Docs directory `aside`.
- The top bar was a labelled `div`. It is now a `header`.
- The floating Docs link is inside a `nav` landmark.
- Three table header cells were empty. Each has a column name.
- Phone tables scrolled sideways, which a keyboard user could not reach. Cells now wrap, as GOV.UK tables do.

Layout checks at 320px require no page-level horizontal scrolling. Code samples keep their own keyboard-scrollable containers.

## Manual checks

Automated checks find only part of WCAG. These need a person:

- **Screen reader.** Read the homepage and one Docs page with VoiceOver or NVDA. Check the order, the headings and the names of the links.
- **Keyboard.** Tab through the homepage and the Docs. The focus ring is always visible, the skip link works, no control traps focus, and the mascot never takes focus.
- **Zoom.** 200% and 400% zoom, or 320px wide. No horizontal scrolling and no text cut off.
- **Motion.** With reduced motion on, nothing moves that should not, and the mascot does not appear by itself.
- **Colour.** Light and dark themes. A colour-blindness simulator on the track and level colours.
- **Plain language.** The Docs read at a reading age a 13-year-old can follow. GOV.UK's content guide is the reference.
- **Still open.** Real browser zoom, NVDA and VoiceOver, speech control, physical devices, and a full flash-luminance assessment.

## Docs spacing

Each Docs section starts with a rule and room above it: 84px above the heading, with the rule 36px below. Paragraphs and tables have more space, so long pages read in blocks.

## What visitors can change

The **Accessibility** tab is a vertical label on the left edge, with a 44px minimum target. It opens a native dialog. `/accessibility` is the fallback when JavaScript is off: the same settings, plus a short statement. Footer links point to it on the homepage, Docs and error pages, and the mobile menu and Docs Guides drawer include it too.

On phones the tab stays at the top, retracts while scrolling down and reveals on scroll up or on focus. It never changes page width.

| Setting | Choices |
| --- | --- |
| Reading size | 100%, 125%, 150%, 200% |
| More text spacing | On or off |
| Font | Normal, or Phantom Sans (self-hosted WOFF2 from Pixl's font files, no runtime requests) |
| Larger controls | On or off. Navigation, links, buttons and footer links become 44px minimum |
| Stronger contrast | On or off. The device's `prefers-contrast: more` is always honoured |
| Colour vision | Standard, Protanopia, Deuteranopia, Tritanopia, Achromatopsia |
| Reduce motion | On or off. The device setting is always honoured |
| Grain | Animated, Still, Off |
| Underline links | On or off |
| Hide background grid, Hide ASCII drawings, Hide mascot, Hide extra markings | Each on or off, each affecting only its named layer |
| Use system cursor | On or off |

- New choices default to off. The current look stays the default.
- Choices apply at once, persist across routes and reloads, and sync across tabs. With storage blocked, the current page still works and the default look remains.
- Reset clears the visitor's own choices only. Device reduced motion and device contrast stay active.
- An explicit "off" for reduce motion never overrides a device request to reduce motion.

### Rules for the preferences

- Storage keys include `loadout-theme`, `loadout-color-vision`, `loadout-reduce-motion`, `loadout-grain` and `loadout-underline-links` (`display-preferences.ts`). A saved `loadout-color-safe` of "true" migrates to Deuteranopia. Old Simplify choices migrate to the separate decoration choices.
- Reading size scales each base size once, including headings, settings labels, Close and Reset. Wider spacing applies to the text elements and controls, not only to their containers.
- Reading layouts (the wider hero measure, docked shortcut and stacked settings) turn on only when reading size is above 100% or More text spacing is on. Contrast, palettes and decoration choices do not turn them on. At 320, 390 and 1440px the defaults are unchanged.
- The dialog is native. Escape and Close return focus to the opener. The dialog closes on an outside click only when both pointer-down and pointer-up are outside. It never opens on arrival. Close stays reachable on short phones.
- Hiding a decoration stops the layer. It is not only made invisible. Hidden mascot and art effects do not run.
- Forced colours are honoured natively. Menu, theme and Docs controls have forced-colours-safe graphics or visible fallback text. The app does not blanket-disable forced colours.

## Colour-vision palettes

Each palette is an opt-in preset, not a clinical simulation, and essential information must stay understandable in Standard.

- **Protanopia and Deuteranopia.** Blue and orange accents.
- **Tritanopia.** Homepage icon sprites tinted warm orange in both themes, and the system pointer (the custom cursor PNGs have fixed blue and yellow fills).
- **Achromatopsia.** Homepage icon sprites in greyscale, and the system pointer. Grey luminance levels plus text and shape cues.
- **Accent values.** Dark: blue `#56B4E9`, orange `#E69F00`, dark ink on blue. Light: blue `#005A8D`, ochre `#7A4600`, light text on blue.
- **Contrast on the page backgrounds.** Dark blue on `#222627` 6.62:1. Dark orange on `#222627` 6.78:1. Dark ink on dark blue 7.66:1. Light blue on `#DDD3BF` 4.97:1. Light ochre on `#DDD3BF` 5.23:1.
- **Colour is never the only cue.** Links keep their underlines. Status and track labels carry words, shapes or line styles.
- **Dark Era-step hover.** In every dark profile, including Standard, the hover keeps the step name in theme text on a graphite panel. The active accent marks the hover on the border and inset edge, not as an accent fill.

## Current rules for the content

- One `h1` per page. Track and process-card titles are real `h3` headings, with browser heading defaults reset so the look is unchanged.
- Decorative ASCII art and duplicate prize lists are hidden from screen readers.
- Genuine foreign-language phrases are marked. The page language stays English.
- Small light-mode accent text is at least 4.5:1 on its actual panel. The `#C4491F` links and Era numerals were failing and were darkened.
- Code blocks in Markdown are focusable, labelled code examples with a visible focus ring. Raw HTML stays off.
- The floating Docs link's name contains the visible words "LOADOUT DOCS".
- Docs search shows the matching page title alone. The heading and excerpt stay indexed, the result count is polite, and ArrowDown, Return and Escape work.
- The footer and error pages keep the theme switch and footer text inside landmarks.

## Mascot and motion

- No visitor-facing pause button exists, and no saved pause state. Reduce motion is the stop mechanism.
- The mascot ("Orry" in the earlier mole brief, removed; see git history) is optional decorative play. It never takes focus, and no essential document function needs it. Automatic appearances honour reduced motion.
- The footer has no mascot control section.
- Reveal content shows when motion is reduced. It is not frozen invisible.
- Timers and listeners are cleaned up on navigation.

## Not carried

The remediation logs, owner correction rounds, verification counts, agent ownership lists and the earlier merge notes are in git. The "Accessibility remediation" section's layout and motion owner lists were working notes and are not rules.
