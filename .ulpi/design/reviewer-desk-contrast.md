# Reviewer desk: brighter colours that still read

> **Superseded 14 Dec 2026 by `staff-monochrome.md`.** The desk is black and white now, so there are no colour tones to brighten; the contrast thresholds in its Acceptance section are carried into the new brief and still bind.

Scope: colour tokens of the staff desk only (`apps/landing/reviewer-dash`, `app/(reviewer)`). The desk keeps its quiet, minimal look.
No layout, copy, motion, icon or feature change.

## Design read

A staff tool read for hours. Colour says status and where to act; words must always be readable. The earlier contrast pass met part of
that by dimming the colours themselves. This change keeps the colours as drawn and moves the accessibility work to the words.

## Rules

1. A tone has two values. `--hc-<tone>` is the colour as drawn: fills, borders, dots, meters, charts and tints. `--hc-<tone>-ink` is
   for words and meaningful icons in that tone.
2. Words on a solid accent use `--on-primary`: dark ink, except on purple, where only white passes.
3. A badge's word is its tone mixed with the text colour, one share per theme (70% dark, 40% light). No tone has its own text rule.
4. Text steps stay distinct in both themes, strongest first: text, secondary, muted, placeholder.

## States

Rest, hover (table rows and buttons), active navigation, selected, disabled (unchanged, opacity), focus (unchanged outline).

## Acceptance

- Badge words, muted text and solid-accent words are at least 4.5:1 on the page, card, sunken and hovered-row surfaces, both themes.
- Meaningful icons and focus outlines are at least 3:1.
- axe reports no color-contrast violation on the desk pages checked, dark and light.
- Primary and accent fills are the colours the desk had before the earlier contrast pass.

## Not covered

The editor themes in `themes.css` (not offered by the settings page).
