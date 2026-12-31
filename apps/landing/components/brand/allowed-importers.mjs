// Who may import components/brand (see docs/design/system/design-system.md, Participant primitives). Brand pieces are the ambient koi and the other art moments; a work screen
// must not pull them in by accident. Allowed without being listed: components/brand itself and components/shell (the frames mount the
// opt-in koi). components/ui never imports brand; a lint rule enforces that and has no exceptions.
//
// A page that earns a brand moment (the first empty Projects state, a first-approved-ship celebration, the profile showcase)
// is added here, with the moment named in the comment, in the same change that adds the import. Paths are relative to
// apps/landing; a trailing slash means a whole folder. ESLint (eslint.config.mjs) and the design-debt check
// (scripts/design-debt.mjs) both read this list, so there is one place to look.
export const BRAND_IMPORT_ALLOWLIST = [
  // The first empty Projects state: one static ASCII lantern.
  "app/_components/platform/ProjectsEmpty.tsx",
  // The This Era sheet: the sidebar's pointer-reactive dot screen on its free side (owner asked for it, 31 December 2026).
  "app/_components/platform/community/EraHero.tsx",
];
