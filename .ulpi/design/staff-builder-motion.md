# Staff desk and builder dashboard motion

Binds to `DESIGN.md`, the design system (Motion), [Field Zine](../../docs/design/system/ui-theme.md) (Motion) and `site-motion.md`. CSS only; no new features, copy or dependencies.

## Audit
- Already there: sliding pills (260ms), sidebar groups (200ms), dialogs (180/130ms), top-bar and select menus, drawers, account menu, button press and lift, theme crossfade.
- Gaps: desk disclosures and filter folds snapped open; filter dropdowns snapped; desk pages swapped with no entrance; the desk had two easings and literal durations; summaries, desk tabs, sidebar links, checkboxes and shop arrows gave little or no hover or press feedback.

## Changes
- Tokens: desk `--t-enter` 180ms, `--t-leave` 130ms, `--t-fold` 200ms, `--ease` set to the design system curve. Participant `--pf-dur-leave` 130ms and `--pf-dur-slide` 260ms beside `--pf-dur` and `--pf-dur-fast`.
- Desk: page blocks fade and rise 6px on arrival (tab strips stay still); disclosures and folds open to their height; dropdowns drop in; summary hover; tab and filter-button press.
- Participant: transform and opacity only. Sidebar link, tab, checkbox and shop arrow press; card direction arrows nudge on hover and focus; the Accessibility groups fade in.

## Left out on purpose
- No participant page or sheet entrance: Field Zine says sheets do not lift or animate in, and participant motion is feedback only. Adding one needs an owner decision.
- Filter choices still switch at once.

## States and accessibility
- Everything new sits under `prefers-reduced-motion: no-preference` and is off with the Reduce motion setting.
- Browsers without `::details-content` or `interpolate-size` open disclosures at once.
- No layout shift at rest; focus, keys and roles unchanged.
