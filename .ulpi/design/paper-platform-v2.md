# Paper platform v2: scoped UI brief

Status: owner-approved decisions, 5 Dec 2026. Source: four read-only brainstorm reports and the owner's answers below.
Branch: `feature/participant-paper-v2`, based on `feature/workbench-ui-pass` (`0c007be3`). Nothing here authorises a product-policy, copy, eligibility or pricing change.

## Design read

The look stays: cut-paper sheets with wavy edges, Field Zine tokens (`--pf-*`), Pixelify Sans for display and controls, IBM Plex Mono for body. The change is consistency and craft: one filter line, one button set, one tab count style, paper effects that explain state, and Docs in the same paper language. The primary user is a teenage builder on a laptop or phone, so targets stay large and text stays readable.

## Owner decisions (binding)

1. Body text on the platform is **15px**. Docs keep 16px unless the Docs stream needs otherwise. Update `docs/design/system/ui-theme.md` and `design-system.md` in the same change, and add a 15px body token. Do not change the 16px button and tab labels.
2. The find line keeps a **Search button** (a quiet paper button, not a filled blue one).
3. Sort stays a **dropdown**, but it is restyled to the paper language (boxed, Pixelify label, paper arrow, focus ring).
4. The find line is used on **Explore, Shop, Ideas and Expeditions**.
5. Keep the **sidebar** as it is now. No change to navigation structure.
6. The wishlist **save star shows even when ordering is off**.
7. **Community Suggestions merges into Ideas.** The Community page links to Ideas instead.
8. **No sample labels** rule covers Community too.
9. **Motion is allowed** for three paper effects only: the pencil writing the project name after create, a rubber stamp on ship submission, and a strip of tape on a saved journal entry. They must look hand-made, not templated: short, physical, ease-out, no bounce, no glow, no confetti. Follow `emilkowal-animations`. Every effect respects `prefers-reduced-motion` and shows its end state at once.
10. ~~Handwriting faces (`augiepixel`, Shantell Sans).~~ **Withdrawn by the owner on 5 December 2026** after seeing them: no handwriting face on the platform or Docs. Titles keep Pixelify Sans.
11. Docs: **one paper sheet per H2 section**, **dark code blocks** for contrast on paper, quiet search field.
12. 3D: **worth it, but restrained.** One Three.js pencil on project-create success, dynamically imported, never blocking submit. A flat CSS mask reveal is the baseline and the reduced-motion path. Add the three dependency only in the creation stream.

## Tokens and components (owned by the kit stream)

- `FindLine` (`components/ui/FindLine.tsx`): boxed input, quiet Search button, optional result count, optional star "Saved N" link. Used by every find surface.
- `PaperSelect` (`components/ui/PaperSelect.tsx`): native `<select>` restyled. No custom listbox, so keyboard behaviour stays native.
- Button set in `components/ui/Button.tsx` and `button.css`: primary, secondary, text (underlined), danger, icon glyph toggle. Hover lifts, press sinks.
- Tab count: a space before the number ("Saved 3", never "Saved3"). Fixed in `Tabs.tsx`.
- Body token: 15px (decision 1).

## Acceptance (every stream)

- No raw colour, stray font, or off-list breakpoint added. `bun run design-debt` counts must not rise against `apps/landing/design-debt-baseline.json`.
- Keyboard: focus visible, Enter and Space work on every control, Escape closes overlays.
- Phone width (390px): no horizontal page scroll, targets at least 44px tall.
- Reduced motion: each effect shows its final state with no animation.
- No new `console.error`, no axe violations on the changed page.
- Copy is unchanged except where a stream owns it, and no sample labels appear in Community.

## Ownership (one tree, one owner per file)

| Stream | Files it may edit |
|---|---|
| Kit | `styles/platform/*.css`, `components/ui/Button.tsx`, `components/ui/button.css`, `components/ui/Tabs.tsx`, `components/ui/tabs.css`, new `components/ui/FindLine.tsx`, `components/ui/PaperSelect.tsx`, `docs/design/system/ui-theme.md`, `docs/design/system/design-system.md`, `.ulpi/design/paper-platform-v2.md` |
| Community and Suggestions | `app/(platform)/dashboard/(shell)/community/**`, `app/_components/platform/community/**`, `community*.css`, `ideas` suggestion routes only (no `ideas.css`, no `IdeaSearch.tsx`) |
| Creation effect and title font | `NewProjectWizard.tsx`, `NewProjectCompact.tsx`, `wizard.css`, new `components/effects/creation/**`, `app/layout.tsx`, `public/fonts/**`, `docs/source-audit/**`, `docs/design/asset-catalog.md`, `apps/landing/package.json` and `bun.lock` (for `three` only) |
| Docs | `app/docs/**`, `app/docs.css` |
| Ship stamp, tape, motion | `ShipPanel.tsx`, `ShipTabEntry.tsx`, `projects/[id]/ship/**`, `ship.css`, `JournalEntryCard.tsx`, `project-journal.css`, new `components/effects/stamp/**` and `components/effects/tape/**` (`reduced-motion.ts` is already created) |
| Shop and wishlist | `ShopCard.tsx`, `ShopRails.tsx`, `ShopSearch.tsx`, `SaveButton.tsx`, `shop.css`, `shop/**` routes, wishlist action code |
| Explore, Ideas and Expeditions | `ExploreSearch.tsx`, `ExploreFeed.tsx`, `ExploreCard.tsx`, `explore.css`, `explore/**`, `IdeaSearch.tsx`, `ideas.css`, `ideas/**` (list and detail), `expeditions*.css`, `expeditions/**` |
| Projects, profile and page tops | `ProjectsGridCard.tsx`, `ProjectTabs.tsx`, `projects-list.css`, `projects/(list)/**`, `projects/[id]/page.tsx`, `profile/**`, `ProfileView.tsx`, `profile.css`, `ledger/**`, `orders/**`, `notifications/**` page tops |

Rules for every stream:
- Edit only your files. If you need a change in a file owned by another stream, write the request in your report instead of editing it.
- Do not commit, push, open a PR, or post to Slack. Do not run `next build`, the full test suite, or `playwright test`. Run only the targeted checks in your brief.
- Do not create, delete or edit records in the dev database beyond what your check needs. Do not touch `docs/keepsakes/`.
- Keep the text of this change about the change itself.
- Write your report as a file under the scratchpad directory and give its absolute path, the changed files, the checks you ran, and anything you could not verify.

## Gates

- Per stream: `bun x eslint <your files>`, `bun x tsc --noEmit -p apps/landing` (one run at the end of your stream), and `bun test <your spec files>`.
- End of all work, run by the integrator only: lint, typecheck, `bun run design-debt`, targeted specs, axe on changed pages, and a restart of the dev server on 3003.
