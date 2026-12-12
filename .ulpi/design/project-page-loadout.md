# Owner project page: the loadout (direction B)

Status: owner request, 10 December 2026, one of two directions for `/dashboard/projects/[id]` that the owner will compare. Not reviewed by the owner. It changes the layout of [`project-workbench-page.md`](project-workbench-page.md) and keeps everything else of it. Colours, faces and sheets are those of [the Field Zine theme](../../docs/design/system/ui-theme.md).

## Design read

The builder's own project, read as a loadout: what this build is carrying and what it still has to pack before it can ship. One glance answers four things in this order: where it stands and the one next step; the track and its level; the tools equipped; the ship kit still to pack. The journal follows straight after and keeps the widest column.

Direction: the existing industrial field-manual zine, with one new signature, the **slot**. Everything the project carries or still needs is drawn as a square slot: a solid track-colour slot is packed, a dashed slot is free or missing, a hatched slot is waiting (the same hatch as pending hours in the sidebar core box). The track drawing sits in its slot at a whole-pixel size. The counterfactual test: a generic project page would show a progress bar and a checklist; this one shows a case of slots that only makes sense in LOADOUT, where projects carry a track, tools and a ship kit.

Dials: variance 4, motion 1 (no new motion), density 5.

## What moves where

| Was | Now |
| --- | --- |
| Track level sheet in the side rail | Track compartment of the Loadout sheet, under the next step |
| Ship requirements line in the side rail | Ship kit compartment: one slot per ship check, the missing checks named as dashed tags, the existing "N ship checks left." line and link |
| Toolbelt only inside its tab | Toolbelt compartment: the two slots, the tool in each or a free slot, the existing "1 of 2 slots in use" count, a link to the tab |
| Cover beside the identity and the route | Cover beside the identity only, so the route and the loadout run the full width |
| Side rail beside the route and the tabs | Side rail beside the tabs only: stats, links, collaborators, cover upload, activity |

Nothing is removed. Every heading, line, link, control, test id, `?tab=` address and state stays. The ship checklist itself (messages, attestation, submit) stays on the ship page; the kit shows only each check's label and state, which the page already computes.

## Layout

```text
Back to projects
status  track  handle  started                     [ cover ]
Title (h1)
Description
[ route ............................................................. ]
[ Next step  text                         [one filled button]  links  ]
[ Loadout                                                              ]
[ [Track: slot sprite, name, LV, meter] [Toolbelt: 2 slots] [Ship kit] ]
[ Journal | Ship | Toolbelt | Settings ]            [ stats, links,    ]
[ the open tab                          ]            [ collaborators    ]
                                                     [ upload, activity ]
```

- From 1100px: two columns only from the tabs down (main 1fr, rail 300px). The cover is 300px beside the identity. The Loadout sheet's compartments sit in three columns at 1fr 1fr 1.4fr: the kit is the widest because it names what is missing (not three equal cards).
- 640 to 1099px: identity beside a 240px cover; Track and Toolbelt side by side, Ship kit full width below them; tabs; the rail as a wrapping row.
- Under 640px: cover banner, identity, route sheet, Loadout (Track, Toolbelt, Ship kit stacked, each compact), tabs, rail.
- Reading size 150% and 200%: one column everywhere, compartments stacked.
- DOM order is the visual order at every width.

## Components

### Loadout sheet (`ProjectLoadout`, server component)

One `pf-paper` sheet, `h2` "Loadout" (sheet heading). Three compartments, each a flat sunk tint (sheet inside a sheet, no edge) with an `h3`.

- **Track level** (`h3`). A 64px slot (2px border in track ink) holding the track drawing at 64px (2x of the 32px file), or 48px slot with the 32px drawing under 640px. Beside it the track name in track ink and `LV.n` as a medium figure. Under it the existing 20-step meter and the existing rows: Hours to next level, Prize discount. No track: a dashed empty slot and the existing "Choose a track in Settings..." line with its Open Settings link.
- **Toolbelt** (`h3`), with the existing count "n of 2 slots in use". Two slots as rows: an equipped tool shows its title and its status word (the shared `Status`); a confirmed use has a solid track border, a pending one a hatched edge; a free slot is dashed and reads "Free slot" ("Empty slot" when equips are closed), so the tab's own "Slot n is free" is not said twice. Declined uses are not slots and stay in the tab. The compartments are groups under their h3, not regions, because the Toolbelt tab owns the "Toolbelt" region. A text link "Open Toolbelt" opens the tab.
- **Ship kit** (`h3`). While the journal is open: a row of 16px slots, one per ship check (packed solid track fill, missing dashed, waiting hatched; hidden from screen readers), then the existing summary line (`data-testid="project-requirements-summary"`), then the missing checks' labels as dashed tags in a list, then the existing "Review ship requirements" link. When the project is with a reviewer or decided: the parcel sprite and "Packed and shipped." The next step already says where it stands, so nothing else repeats.

### Unchanged

`StageProgress`, the next-step block and its one filled button, `ProjectTabs`, every tab panel, the rail figures, links, collaborators, `CoverUpload`, `ActivityHeatmap`.

## States

New draft with no entries, draft with entries, needs changes, submitted, in review, approved, rejected, banned; no track; no tools; one tool pending; both slots used; equips closed; all checks packed; Hardware (Lapse and bill-of-materials checks); uploads on and off; created notice; long title. Loading and not-found are unchanged.

## Accessibility

- Heading outline: h1 title; h2 Description (hidden), Project progress (hidden), Next step, Loadout, Project sections (hidden), Project stats, Project links, Collaborators; h3 Track level, Toolbelt, Ship kit.
- Slots and the meter are `aria-hidden`; the words beside them carry the meaning (track name, level, status words, the checks-left line and the named missing checks).
- Colour is never the only signal: packed, missing and waiting differ by fill, dashed border and hatch. Forced colours: packed slots CanvasText, missing dashed CanvasText, waiting outlined.
- 44px targets on every link, visible focus, no sideways page scroll at 320, 390, 1440. axe clean at 390 and 1440 in both themes.

## Motion

None added. Links and the button keep the shared feedback.

## Acceptance

1. At 1440 the order is identity, route and next step, Loadout, then tabs beside the rail; the next-step button is the only filled button in every state.
2. Track, level, tools equipped and missing ship checks are visible without opening a tab, in draft, submitted and approved.
3. No horizontal overflow at 320, 390 and 1440 in both themes; nothing cut off or overlapping.
4. Existing project-page browser specs pass, updated only where they name the old rail headings.
5. Only `--pf-*` and `--tk*` tokens; breakpoints 640 and 1100; `bun run design-debt` does not rise.

## Pre-flight

Identity lock: only Field Zine tokens and existing sprites at 32px or 64px. Anti-slop: no three equal cards (1fr 1fr 1.4fr, different content shapes), no nested sheets (compartments are flat tints), no new copy beyond "Loadout", "Ship kit", "Open Toolbelt", "Free slot", "Empty slot" and "Packed and shipped.". One filled button. No "it is public" notices (owner, 11 Dec 2026): the created message reads "Project created. Write your first journal entry when you start work." and the comment hint gives only the length limit. Self-critique (1 to 4): hierarchy 3, distinctiveness 3, consistency 4, accessibility 4, density 3, states 4, copy 4, buildability 4: 29 of 32.

## Build handoff

Built in this branch: `ProjectLoadout.tsx` and `project-loadout.css` in `apps/landing/app/_components/platform/`, a small structural change to the page (the Loadout sheet after the route sheet, the track level and ship requirements sections leave the rail), and grid areas in `project-page.css`.
