# Workbench primitives: ui, shell and brand split (P1a PRs 1 and 2)

Status: implemented on branch `wb/ui`. Owner decision D1 (the locked design system may change, with the doc updated in the same change) and the Workbench plan sections 6.6, 8.1 and 8.2. Skills loaded for this stage: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations. svg-design and the pixel-art skills were not used (no new icons or sprites).

Design read: a quiet field-manual workbench; the primitives are plain, square, token-driven and calm. Nothing here is decoration. No page is migrated in this stage; pages adopt the primitives one feature per later PR.

## Scope

- New `apps/landing/components/ui/`: Button, IconButton, Field, Input, Select, Textarea, Checkbox, Switch, InlineError, FormErrorSummary, Tabs, SegmentedControl, Dialog, Drawer, Sheet, Status, Callout, EmptyState, Skeleton, PageHeader, DataRow, Metric, ActionBar.
- New `components/shell/` (moved: PlatformShell, PlatformSidebar, PlatformNav, PlatformAccountMenu, PlatformBell, FocusFrame, PlatformBackdrop, SectionTabs) and `components/brand/` (moved: KoiPond, AmbientKoi, koi.css). Only the koi pieces exist as brand components today; rulers, hatching and registration marks are CSS only.
- New `styles/platform/tokens.css` (scales) and `base.css` (the one focus rule).
- Lint: `components/ui` may not import `components/brand`; pages import brand only from the allow-list file `components/brand/allowed-importers.mjs`.

## Contracts

- Button: variants primary, secondary (default), ghost, danger; sizes md (44px), lg (52px); `loading` sets aria-busy and disables; `href` renders a link. At most one primary per action group (ActionBar warns in development).
- IconButton: `label` is required and becomes the accessible name; 44px target.
- Field: label above, hint, error below. One place wires `id`, `aria-describedby` (hint then error) and `aria-invalid` for Input, Select, Textarea; Checkbox and Switch wire themselves.
- Tabs and SegmentedControl: words, not boxes. Link mode keeps `aria-current="page"`; state mode uses tablist/tab (Tabs) or radiogroup/radio (SegmentedControl). Arrow keys, Home and End move focus (and select in state mode). Roving tabindex in state mode.
- Dialog: wraps PfModal. Sizes confirm, form, wide; variants default and danger. Focus return and busy blocking come from PfModal unchanged.
- Drawer and Sheet: native dialog, edge-anchored, Escape and backdrop close, focus returns to the opener, 180ms transform and opacity only.
- Status: closed set of keys, each with a fixed label and one tone from semantic tokens; the word is the signal.
- Callout: info, warning, error, success; text label is always present, never colour alone.

## States and accessibility

Every control has hover, focus-visible (the global rule), active, disabled, loading (Button) and error (fields). Forced-colors uses system colours. Under reduced motion or the Reduce motion setting nothing animates. Targets are 44px minimum (52px with Larger controls). Text sizes use the type scale with a 12px floor.

## Acceptance

- `bun run lint`, `typecheck`, `test`, `deadcode` and `design-debt` pass; design-debt does not rise.
- Each primitive has a test covering roles, aria wiring, variants and disabled or loading states.
- design-system.md has a "Participant primitives" section that matches the code.
- No page other than the moved shell pieces and their import paths changes.
