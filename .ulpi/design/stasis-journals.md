# Journals as in Stasis (30 December 2026)

Scoped brief. Binds to [`DESIGN.md`](DESIGN.md). It replaces the writer and entry-page layout of
[`pixl-style-journals.md`](pixl-style-journals.md) (which said "no new look"); that brief's rules for hours, text and photos stay.

## Owner request

Journalling should feel as it does in Stasis, one to one: the builder decides where a photo sits, the writing part looks better, and
photos go on the Hack Club CDN with the owner's own account. The project page's journal cards are liked and do not change.

Source read: `references/stasis` `app/components/sessions/SessionForm.tsx`, `app/components/projects/Timeline.tsx` and the session
new and edit pages.

## The writer (new and edit)

One column, 768px: guidelines plate; one plate with title, time as H : MM, the `@uiw/react-md-editor` box (toolbar, text and live
preview; text only below 900px), counts and draft state; one full-width Save. Edit ends with "Delete this entry...".

- A photo button, drop or paste uploads and writes `![name](address)` at the cursor. The text is the truth: the entry holds the
  photos its text shows, and the bracket words are each photo's description.
- An upload the text no longer shows is listed under the editor with "Put in text" and, if never saved, "Delete".
- Entries saved earlier get their listed photos placed after the text when edited.
- The draft is kept in localStorage and says "Draft saved HH:MM". It is not restored over an entry that changed since.

## The entry page

Stasis's timeline card: a line with a page mark, one sheet with who, hours logged or approved, date, an edit pencil, the title, then
the Markdown with photos inline (at most 16rem high).

## Where it differs from Stasis, on purpose

LOADOUT's colours and type, not Stasis's brown and cream. LOADOUT's rules: title optional; time optional (Hackatime time counts by
itself, so requiring it would count it twice); 100 characters per logged hour, not a flat 250; one photo per 4 hours, at most 6.
One Lapse link per entry. No video clips for long sessions (not built). Raw HTML is never run, and Tab leaves the editor.

## CDN decision (owner, 30 December 2026)

Closes the three open points in `docs/source-audit/reference-audits.md`.

- **Owner:** the files are on the CDN account whose key is in `LOADOUT_HACKCLUB_CDN_KEY`, the owner's own.
- **Access:** a CDN address is permanent and public. Signed-in-only access no longer holds for photos stored there.
- **Retention:** removing a photo from an entry, or deleting the entry, project or account, deletes the CDN file. A failed delete is
  logged and leaves the file.
- Only journal photos go there, after the server re-encodes them without location data. Covers and reviewer screenshots stay local.
- **Switched off for now (owner, 31 December 2026):** photos use the local store, as before. Uploading to the CDN needs
  `LOADOUT_HACKCLUB_CDN` set to `on` as well as the key.

## Acceptance

`e2e/journal-writer.spec.ts`, `e2e/project-journal.spec.ts`, `lib/platform/cdn.test.ts`, `lib/platform/journal-writer.test.ts`.
