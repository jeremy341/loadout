# Plates, sidebar and page tops

**Status:** building on feature/loadout-next, 28 Dec 2026. The owner saw mockups and asked for a first version.

## What the owner asked for
- Sidebar: the grouped rail (option A).
- Projects: the new page format. No "Next up" box. Project cards and their placeholder covers stay as they are today.
- Phone: the drawn Projects screen (slim top bar, list, bottom bar of five).
- Ship page and new project screen: redo both.
- Shop: improve on the drawn version.
- Keep colours, homepage, film grain and faces.

## System
- Plate (`pf-plate`): the default box. Flat `--pf-paper`, 1px `--pf-rule` edge, square, no mask or filter.
- Openable plate (`pf-plate pf-plate-open`): adds a 4px hard shadow. Only things that open or press have a shadow.
- Torn sheet (`pf-paper`): project cards, and at most one other thing on a screen.
- Slot (`pf-slot`): dashed while empty, solid when filled.
- Selection (`pf-ink`): ink fill for the current page, tab, filter or step.
- One filled button per screen, in the page header where there is one.

## Shell
- From 900px: a flush rail, 232px, one right edge. Groups Build (Projects, Expeditions, Docs), Crew (Explore, Community),
  Kit (Shop, Orders, Custom Orders), each link with a pixel sprite. The depth box, then one row at the foot: picture,
  handle over Ore, notifications and theme. No floating top bar.
- Below 900px: a slim top bar (wordmark, Ore, notifications) and a bottom bar: Projects, Explore, Shop, Community, More. More opens
  the drawer with the rest.

## States and accessibility
Keyboard order, skip link, focus ring, 44px targets, both themes, forced colours, 200% reading size, no horizontal scroll at 320px.
`aria-current` marks the current link. No new motion.
