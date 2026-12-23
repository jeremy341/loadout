# Site motion: sliding indicator, dialogs, pending navigation

Binds to `DESIGN.md` and the design system (Motion). Owner direction: motion everywhere is smoother, in the sliding-pill style. No new features, copy or policy.

## Rules
- One moving indicator, `components/ui/SlidingPill.tsx`, for tab strips, navigation segments and sidebars. It takes the look of each surface: a raised pill on the reviewer desk, a square paper tab on the platform, a 2px side bar in the platform sidebar, a 3px bar under the homepage nav, the sunk plate with its rust or teal edge in the Docs.
- Indicator 260ms, `cubic-bezier(.22, 1, .36, 1)`. Dialogs and menus enter in 180ms and leave in 130ms (opacity and a small translate). Theme change crossfades in 220ms for pointer input; keyboard stays instant. Sidebar groups open in 200ms.
- Filter choices (segmented filters, "Affordable only") do not move; they switch at once.
- Reviewer navigation answers a click at once: the indicator leaves, a 2px bar runs under the top bar and the old page dims if the wait is noticeable.

## States and accessibility
- Without script or before measuring, the selected item keeps its own style. Forced colours keep the original styles.
- Reduced motion (device or the Reduce motion setting): every change is immediate.
- The indicator and progress bar are `aria-hidden`. Focus, keys, roles and dialog focus return are unchanged. A collapsed sidebar group is `inert`. The homepage nav marks the section in view with `aria-current="location"`.
- Browsers without `overlay` or `::details-content` close without the leaving transition.

## Acceptance
No layout shift from the indicator; correct position after resize, rail collapse, group open and font load; phone widths scroll tab strips as before; typecheck, lint, unit tests pass.
