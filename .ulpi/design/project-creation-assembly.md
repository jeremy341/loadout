# Project creation: assembly sheets

Status: scoped implementation brief, 3 December 2026. Binds to DESIGN.md, docs/design/system/ui-theme.md and shared-paper-controls.md. Presentation only.

## Design read

A cut-paper assembly workspace for young builders: expressive track drawings on the question sheet, with the real project card taking shape beside it. Replace the narrow centred questionnaire, not its behaviour. Field Zine's graphite/cream paper, pixel display headings and existing controls remain locked. Impact 4, fit 5, feasibility 5, performance 5, consistency risk 1. Variance 5, motion 1, density 5. No new art, palette, fonts, dependencies, background layers or animations.

## Scope and flow

NewProjectWizard, NewProjectCompact, ProjectPreviewCard, wizard.css and creation-only focus.css selectors. Keep the six software steps and five hardware steps, existing heading and control names, fields, order, validation messages, storage keys, draft restoration, memory, optional links, Hackatime/Lapse, leave guard and server action. Compact remains a single page with remembered choices, no sparks or step navigation. No changes to lib/platform or shared controls.

## Composition

- Use the existing wide content token, with a two-thirds question sheet and one-third live preview from 900px. The top identifies New project; the existing numbered step names become a clear paper-index strip with a separate current-step count.
- Kind choices show the existing tools/hardware sprites at 64px. Track choices show their own drawings, name and existing explanation in broad rows. Retain native radio controls in the wizard and shared SegmentedControl in compact.
- Question headings are left aligned. Fields remain one column and stable during typing. Preview content is non-live, clamped with reserved space; cover geometry does not change with each title keystroke.
- Review pairs the preview with the full idea and supplied links, track and name. Existing steps offer corrections. Repeat the exact public-project warning before creation.
- Compact uses one paper form sheet, strong kind/track choices, existing field labels, a companion preview and one primary Create project action.
- Below 900px questions lead. Hide the wizard companion on early steps; show it after the name/review questions. Compact preview follows fields. The action bar follows the content, with no fixed overlays or focus obstruction. Below 640px step buttons form a three-column grid and choices stack; all control targets remain 44px or the larger-control token. At enlarged reading sizes allow natural wrapping and stacking rather than shrinking text.

## States and accessibility

Preserve empty/selected/invalid/restored/dirty/loading/success/server-error behaviour exactly. No new listeners or state owners. Selection has words and borders, never colour alone. Preserve heading focus and keyboard radio navigation. Decoration has empty alt text and can be hidden. Shared focus rings, reduced motion, forced colours and both themes remain. No new motion runs during typing or step changes; the shared paper treatment is unchanged. Use real draft data only; unknown content stays explicitly empty.

## Acceptance

Inspect both themes at 1440, 390 and 320px, 200% reading size and forced colours; measure overflow and control targets, keyboard through software and hardware to review, verify public warning/leave guard/restore, and run axe. Never submit Create project on the running server. Update wizard specs to assert the compact preview and richer review without weakening validation/creation checks; preserve helper selectors used elsewhere. Run typecheck, lint, unit tests and design-debt, not builds or e2e specs. All seven project UI preflight skills were loaded; sprite animation and new SVG creation are not applicable. Existing first-run/compact source and the running 1280px screen were inspected before implementation. Shared design files are read-only.
