# Owner project page: the build sheet

Status: owner request, 3 December 2026 (a new layout for `/dashboard/projects/[id]`, with Stasis as the layout reference). Not reviewed by the owner yet. It replaces the layout of area A in [`project-pages-stasis.md`](project-pages-stasis.md) and the owner project page part of [`projects-zine-layout.md`](projects-zine-layout.md). Colours, faces and sheets stay those of [the Field Zine theme](../../docs/design/system/ui-theme.md).

## Design read

A builder's daily workbench for one project: what it is, where it stands, the one thing to do next, and the journal. Cut paper, pixel headings, the track's own colour and sprite. Not a dashboard of equal boxes.

## Layout shapes taken from Stasis

Read from `references/stasis` (the project page, `StageProgress`, `Timeline`, `PreflightChecks`). Shapes only.

| Used | How |
| --- | --- |
| Identity on the left, picture on the right | Title, facts line and description beside the project cover |
| Action row high up, under the identity | One next step with its one filled button |
| Stage strip as its own full-width band | The route, with its one-line message, in the same sheet as the next step |
| The timeline gets the most room | Journal entries are the widest column, one sheet each, on a line with marks |
| Delete last and quiet | Danger zone is the last sheet of Settings |

Not used: the single narrow column (the owner asked for a side column), badges, complexity tiers, bill of materials, separate design and build stages, inline pencil editing, journal import and export, GitHub preflight rows on this page (our checklist stays on the ship page), the tutorial overlay.

## Layout

From 1100px two columns. The rail is 300px.

```text
Back to projects
[ status  track  handle  started ]              [ cover on paper ]
Title (h1)                                      [                ]
Description
[ route: Draft = Logging - Submitted - ...  ]   [ hours, entries ]
[ note                                      ]   [ track level    ]
[ Next step                  [ one button ] ]   [ links          ]
[ Journal | Ship | Toolbelt | Settings      ]   [ ship, people   ]
[ the open tab                              ]   [ activity       ]
```

- 640 to 1099px: identity and cover side by side, then route, tabs, and the rail as a wrapping row of sheets.
- Under 640px: cover banner, identity, route, tabs, rail. The route is one row of marks; only the current step's word shows, the others stay for screen readers.
- Reading size 150% or 200%: one column. Under 640px the route then becomes a list with every word showing.
- Forced colours: the cover drawing is removed by the theme, so its empty mount is hidden too. Activity cells get outlines.
- One copy of every element. CSS grid areas move them.

## Next step, by state

Presentation only. The text and the ship rules do not change.

| State | Text | Filled button | Beside it |
| --- | --- | --- | --- |
| Open, first blocker is description, track, source or demo address | The blocker | Edit project details (opens Settings) | New journal entry, Open Ship |
| Open, any other blocker | The blocker | New journal entry | Open Ship |
| Open, nothing blocks | Ready to ship | Review and ship (ship page) | New journal entry |
| Changes requested | Read the changes requested | See what to change (ship page) | New journal entry, Open Ship |
| Submitted, in review, second pass, approved, rejected, banned | See where it stands | none | Open Ship |

While the open tab has its own filled button (Save changes, Equip tool, View ship status), the next-step button draws as a plain one.

## Tabs

- Journal: heading, total, hours note, due or locked message, timeline (one sheet per entry, hours as a track-colour tag), ship checks line. The Activity grid moves to the rail.
- Ship: the Submission sheet with the number of checks left as a large figure, or the pixel tick when none are left or it is approved. Hardware adds timelapse and costs, side by side when there is room. The checklist stays on the ship page.
- Toolbelt: tool access, expedition, builders using it. Free slots are dashed cut-outs.
- Settings: project details first, collaborators and profile visibility side by side when there is room, danger zone last.

## Rail

Hours figures (approved, logged, entries, used by), track level with a 20-step meter (the level cap), links, ship requirements line, collaborators, cover upload, activity. The cover upload sits at the top of the rail when uploads are on and lower down while they are off.

The cover drawing now shows on every project, locked ones too, because it is the project's identity. The upload controls keep their old rule.

## Components

| Piece | Change |
| --- | --- |
| `StageProgress` | Takes the track; the current step (or Approved) wears the track sprite; done steps and links fill with the track colour |
| `ProjectTabs` | The "Project sections" heading is for screen readers; a link that opens a tab moves focus to that tab and brings it into view |
| `ShipTabEntry` | Figure or tick beside the status line |
| Others | Unchanged components, arranged and styled under `.pf-wb` so the public page, profile and journal writer do not change |

"Description", "Project progress" and "Project sections" stay as level 2 headings but are no longer drawn: the content says what it is.

## States

Loading and not-found are unchanged. Empty journal, locked journal, journal due, no track, no links, no collaborators, no cover, uploads off, Hardware, created notice, long title.

## Motion, access

- No new motion. Tab and button feedback is the shared one. A tab link that moves the page does so without animation.
- One h1. Track is always written out; colour and sprite repeat it. Current step is marked by size, underline and `aria-current`.
- 44px targets, visible focus, forced colours keep node outlines and meter segments, no page-level sideways scroll at 390 and 320.
- Only `--pf-*` and `--tk*` tokens. Breakpoints 640 and 1100.

## Acceptance

1. At 1440 the tab panel starts far higher than before (659 to 796px).
2. At most one filled button on screen in every state and tab.
3. No horizontal overflow at 320, 390, 1000, 1100, 1440 in both themes.
4. All controls, messages, `?tab=` links and test ids keep working; the public project page, profile and journal writer are unchanged.
