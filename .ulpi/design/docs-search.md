# Docs search box

Scope: the search field at the top of the Docs sidebar and the phone drawer (`app/docs/DocsSearch.tsx`, `app/docs.css`, `app/docs/docs-embedded.css`). Results, index, ranking and keyboard behaviour do not change.

Written 20 Dec 2026.

## Problem

The field was a bare box with the placeholder "Search topics" and the word "Search" on the right, which repeated the placeholder. The browser's own blue clear cross showed once text was typed, and nothing in the box said it was a search at a glance.

## Design

- A pixel magnifier on the left (inline SVG, `crispEdges`, `currentColor`) replaces the "Search" word. It is decorative; the input keeps its `aria-label`.
- A clear button on the right while the field has text ("Clear search", 44px target). It empties the field and returns focus to it. The browser's blue cross is hidden.
- A `/` key hint on the right while the field is empty, on devices with a fine pointer only. Pressing `/` outside a text field focuses the search.
- The field keeps the paper-sunk fill and gets a 2px edge that darkens on hover and focus. The focus ring stays.
- Results keep their list; the title is stronger, the matching heading sits under it, and the current result gets the accent fill as before.

## States

Idle, focused, filled (clear button), loading, results, no results, error with retry. Reduced motion: no transitions beyond colour.

## Responsive

Sidebar (about 280px wide) and the phone drawer. Input stays 16px so iOS does not zoom. No hint on touch devices.

## Accessibility

One named search box, live status line unchanged, clear button is a real button with a name, `/` shortcut does not fire while typing in a field or with a modifier key. Forced colours: borders and the icon use system colours.

## Acceptance

`e2e/docs.spec.ts` search tests pass; axe clean; no overflow 320 to 1440; `bun run design-debt` does not rise.
