# Prize record

**Status:** Area record, 15 Dec 2026. Written from the code on this base. Replaces the dated prize briefs (removed; see git history). The first prize belt and the photo set are live; the card list is an open question (see Owner questions).
**Binds to:** [DESIGN.md](DESIGN.md) and the [design system](../../docs/design/system/design-system.md), sections "Motion", "Cards and rivets" and "Depth markers and rulers".
**Code:** `apps/landing/app/_components/home/PlannedPrizes.tsx` (the belt and its card list), `apps/landing/app/prize-belt.css`, photos in `apps/landing/public/loadout/prizes/`.

## What the belt is

A landing section for builders, in the mine's industrial signage language. The prizes travel along a slow conveyor, like ore through a shaft. Stock cards with a photo could sit on any site. Riveted cards with a white product plate on the mine's grid belong to this one.

The belt shows **examples** of what Ore could buy. It is not a catalogue. No item is offered to order yet, and the section says so.

## The card list

`PRIZES` in `PlannedPrizes.tsx` holds the cards. Each card takes its name, Ore figure and "limited" flag from the shop catalogue, so a card and the shop cannot disagree about a price.

| Category | Example photo |
| --- | --- |
| Embedded boards | ESP32 starter kit (`esp32`) |
| Bench and lab | Soldering iron kit (`soldering-iron`) |
| Single-board computers | Raspberry Pi 5 (`rpi`) |
| Domains | A domain for your project (`domain-grant`) |
| Fabrication | Bambu Lab A1 Mini 3D printer (`a1-mini`) |
| Developer hardware | Framework 16 laptop (`framework-16`) |

Each photo sits on a white plate. Each card shows the category, the example name, and the Ore figure ("{n} Ore") under it.

- **Ore only on the card.** The card shows Ore and no dollar figure. The base rate is internal (see [README.md](README.md)), so no dollar figure appears on the homepage or in the docs prizes table.
- **Photos.** Small WebP files (served through `next/image`, sized for the 230px card). They come from Pixl's shop, used with the Pixl owner's permission under the MIT licence. The source paths are recorded in `docs/source-audit/ATTRIBUTION.md`. The products are other companies' products, shown as examples, not endorsements or promises.
- **Decorative photos.** `alt=""`, because the category and the example name sit beside the photo. The photo plate has a fixed height, so photos cause no layout shift.
- **Prices** are working values. The lead says so: "Examples of what Ore could buy. Working prices, provisional until the shop opens." See [shop-and-money.md](shop-and-money.md) for the callout rule.

## How the belt moves

- Two copies of the same list sit side by side in one track. The track moves by exactly half its width, so the loop has no jump. The second copy is `aria-hidden`, so assistive technology reads the cards once, as a list.
- Each list uses a grid of fixed 230px columns with a 16px gap. Each list is `flex: none`, and each card wrapper has `min-width: 0`. Each list has exactly one trailing gap, so moving by half the track is exact. This stops list sizing from opening a blank interval in the loop.
- One CSS `transform` animation, 70 seconds a lap, linear, with no JavaScript and no React state. Cards fade at the edges with a mask.

### Control and states

| State | Behaviour |
| --- | --- |
| Default | The belt moves left slowly. |
| Pointer over the belt | It pauses while the pointer stays there. |
| Keyboard focus in the belt | It pauses, so a visitor can read. The labelled region (`aria-label="Prizes"`) takes focus and shows the focus ring. |
| Reduced motion | No animation, and the second copy is removed. The visitor scrolls one still list by hand. |
| Photo fails to load | The plate stays white with the name below. Nothing else shifts. |
| Dark and light | The cards use the page's own tokens. The plate is white in both themes. |
| Phone | The same belt, with the same 230px card width. |

There is **no pause button**. Pointer hover and keyboard focus are the pause controls, and reduced motion is the stop.

## Accessibility

- The visible list is a real list. The second copy is hidden from assistive technology.
- The name and category are real text. A screen reader hears "{category}, {example}" once.
- The label and the name sit on the card, not on the photo, so contrast does not depend on the photo.
- Under reduced motion the scrollable region has a visible focus ring and can be moved by keyboard.

## Owner questions

- **Card list.** The code shows six examples. The 25 October brief (removed; see git history) described eight categories (adding Storage with a Samsung T7 SSD and Custom equipment with an enclosed 3D printer), and its one new card was a flight grant at 20 Ore. The flight grant card is not in the code. Confirm the list.
- **Heading.** The 5 December photo brief (removed; see git history) asked for the heading "Proposed prizes". The code labels the section "Prizes". Confirm which is wanted.
- **Prices.** Items are priced from the maker's official US price at 10 Ore = $4.35, rounded to 5, with no markup apart from the Apple computer factor. Printers: Bambu Lab A1 Mini $219 = 505 Ore, enclosed printer (Elegoo Centauri Carbon, the pictured model) $309 = 710 Ore. The earlier 20% raise on the two printers is removed (owner, 22 December 2026).
- **Numerals.** The October brief (removed; see git history) set Ore figures on the homepage in Jersey 10 for legibility. Check whether the figures use that face before the next style pass.

## Skills and motion

The belt animates only `transform`. It pauses on hover and focus and honours the reduced-motion setting. Nothing else moves in this section.
