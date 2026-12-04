# Ideas, after Pixl

Date: 3 December 2026. Scope: `/dashboard/ideas` and `/dashboard/ideas/[id]`. Binds to `DESIGN.md` and
`docs/design/system/ui-theme.md`. The owner found the previous pinboard version too much and asked for Pixl's ideas page as the
reference for features and layout, so this replaces it. For these two pages that request outweighs the general Stasis layout
note. Structure only is taken: no Pixl code, copy or art.

## Board, top to bottom

1. Title and one lead line.
2. Explore section tabs (existing navigation).
3. Board controls below the Explore tabs, clear of the account chips. New and Top and the live search field sit together.
   Open, Taken and Closed sit beside "Share idea" on populated boards and search results. The two groups wrap on phones.
4. "Share idea" is the one filled button. It opens the platform modal with the title field focused. Escape and Cancel close the
   modal and return focus. The draft stays in the form. Sharing closes the modal and leaves "Open it" under the button.
   The caps keep their existing messages and reserve the same space as the builder types.
5. Populated boards use plain sheets, two columns where each can be 440px: author, date and status tag, title, excerpt (180 characters, then
   "Read all"); a foot row with up arrow, score, down arrow, and Apply on another builder's open idea.

New is the default order. `?sort=controversial` still works from an old link. `?status=` and `?q=` are unchanged.

## Empty states

The empty Open board is one centred cut-paper sheet with a small static pixel document, "No open ideas yet" and "Share idea".
The existing page lead explains what to post. The track sprite row and starter panel are removed from the board.
New project keeps its starter lines.

An unsearched empty status keeps the Open, Taken and Closed links and hides sort and search. A search with no matches keeps
all the controls, the "No ideas match" heading and "Clear search and filters". Empty Taken and Closed explain the status and
provide the same clear action. Loading and error states use the existing treatments.

The sheet fits its column at 320px and 390px. Use Field Zine paper, pixel headings and existing control tokens in both themes.
The document sprite is decorative and static. Links and buttons keep 44px targets, visible keyboard focus and their accessible
names. The same composer stays mounted when the first idea fills the board. The description stays capped at 200 words.

## Idea page

One reading column: back link, title, author line, one sheet with the full text and the vote controls plus "N up · M down",
then Applications (author, with Accept, Decline, Close or Reopen), or Apply, or one line saying it takes no applications.

## Votes

Same action and rules. Pressed is a solid arrow on a filled plate against a hollow outline. 44px. A refusal message wraps under
the controls and never changes their width. Your own idea shows the score and "Your idea".

## Not ported from Pixl (needs an owner decision: data or rule changes)

Collaborator roles, hour estimate, image and the "wanted" poster; deleting an idea; one vote that cannot be changed;
applying without a message; an optional description.
