# Docs sidebar and type, paper v2: scoped brief

Status: working brief for the Docs stream, 5 Dec 2026. Scope: `apps/landing/app/docs/**`, `app/docs.css`, Docs layout, `e2e/docs.spec.ts`, the Docs parts of `docs/design/system/design-system.md` and `ui-theme.md`. Source: `.ulpi/design/paper-platform-v2.md` (decision 11: Docs in paper language) and the owner's review of the paper Docs article ("the sidebar could be better"; "Docs font: switch to the dashboard's font? yes").

## Design read

Reading this as: a reading-and-search guide for teenage builders on a laptop or phone, with a paper-platform language: one cut-paper edge per sheet, pixel face for chrome and headings, a quiet directory beside the text. The Docs sidebar should be the dashboard sidebar with a longer list, not a separate product.

Aesthetic direction: **cut paper, quiet directory.** The sidebar is one sheet with the dashboard's wavy right edge and drop shadow. Its controls are text, not boxes. The current page is marked the way the dashboard marks it (heavier weight, 2px left indicator), never a filled slab. The article keeps its sheets; the type is the platform's type (IBM Plex Mono for reading, Pixelify Sans for headings).

Memorable anchor: the wavy sheet edge on the Docs directory, the same edge as the dashboard's sidebar, so the two read as one product.

## Dashboard reference (what the Docs sidebar copies)

- Sidebar: `.pf .pf-side.pf-paper` (`shell.css`, `paper.css`): paper sheet, wavy right edge, drop shadow via `--pf-paper-shadow`, no 1px rule.
- Links: `.pf-tabs a`: 44px tall, 16px weight 500, sentence case, no marker. Current: `border-left: 2px solid var(--pf-link)` and weight 600, no background. Hover: `--pf-ln` background only.
- Head: wordmark only, no boxed button.
- Type: links and chrome in Pixelify (`--pf-font-display`, set by `base.css`); reading text in IBM Plex Mono (`--pf-font-ui`).

## Decisions for this pass

1. **Platform sidebar (Docs inside the shell):** the sidebar gets the paper edge (same mask strips as `paper.css`, copied onto the side because the shared shell may not be edited). `border-right` and the 4px hard edge are removed. The list scrolls inside `.pf-side-docs`, so the paper edge and the head/foot stay fixed while the list scrolls. This keeps the sheet edge on screen at any scroll position.
2. **"Back to projects":** a plain 44px text link with a left arrow, pixel face, no box. Its accessible name stays "Back to projects".
3. **Search:** the field keeps its one-line label and input. The idle helper ("Search public guides by topic or heading.") is visually hidden but still in the DOM, so the field keeps its description and the live status (loading, results, errors) still shows.
4. **Current link:** the dashboard's current-link style: weight 600, a 2px left indicator in `--pf-link` (platform) or `--hl` (public), no filled background. Hover keeps its background.
5. **Group labels:** 14px pixel face (up from 12px), full ink colour (was dim), letter-spacing 1px.
6. **"On this page":** both the article and the contents start at 72px on wide screens, below the account chips (58px), so the heading no longer sits under them.
7. **Type:** Docs use the platform's reading face (`--pf-font-ui`, IBM Plex Mono; `--font-ui` on the public Docs) for body, lists, tables and code, and the pixel face (`--font-pixel`) for headings, eyebrow, labels and the sidebar. Poppins is no longer loaded: nothing else uses it (grepped). Docs body stays 16px.
8. **Public Docs:** the boxed Pixl sidebar and the Pixl back button stay. `e2e/homepage.spec.ts` pins them (lines 629 and 645), and that spec is outside this stream's files. The active link, group labels, search helper and font follow the same rules as the platform. Changing the public box and back button needs a spec change; flagged in the report.

## Acceptance

- Platform and public at 1440 and 390, dark and light: no horizontal scroll, no axe serious or critical, no console errors.
- Every link keeps its order and accessible name; `aria-current` stays on the current guide; targets are at least 44px tall.
- Search keeps its label "Search documentation", its keyboard behaviour (arrows, Home/End, Escape, Enter) and its feedback text.
- The phone drawer keeps its open, close, Escape and focus behaviour. No new motion.
- Body text is 16px; line length stays near 70-80 characters at 1440.
- `bun run design-debt` counts do not rise against `apps/landing/design-debt-baseline.json`.
- No raw colour that is not already a token, except the copied paper values that `docs.css` already holds for the public surface.
