# Participant screens: repair pass

10 December 2026. Repair and polish of recently changed participant screens: Orders and one order, the project Toolbelt finder, Community (This Era) and public forms. Binds to [`DESIGN.md`](DESIGN.md), the design system and Field Zine. No new features, tokens, fonts, dependencies or policy changes.

**Design read:** the same paper workbench. Nothing is redesigned; things that spill, clip or compete are put back inside the system.

## Defects and the rule each fix follows

| Screen | Defect | Fix |
| --- | --- | --- |
| Order rail, dark | The steel rail ahead is almost the sheet's own colour, so the track reads as cut off after the cart. | Dark theme draws the existing `rail-ahead-dim` sprite, as the New project rail already does. |
| Orders list, narrow phones | The order's three facts wrap, leaving "Items" alone on a second line. | Smaller fact figures and a 12px gap at 370px and below. |
| Order page, narrow or large text | The item name is squeezed into a few letters per line beside the quantity and price. | The line stacks when the sheet is narrow, measured in `em`, so it follows reading size. |
| Community | A long unbroken word in a goal spills over the next cards. | Goal and note text may break anywhere. |
| Community | Two filled buttons on one screen. | RSVP in Next up stays the filled one; "Start a project" is secondary. |
| Community | "All news" touches the note sheets. | One step of space above it. |
| Public form | A wide empty band between the title and the description. | The page grid owns the spacing. |
| Form error summary | A wrapped error link has 44px between its own lines. | The link keeps a 44px target with normal line height. |
| Toolbelt finder, narrow | Option rows cut text off part way down. | Meta parts stay on their own line with an ellipsis; row heights grow with reading size and on the narrowest phones. |
| Toolbelt saved tools, narrow | The Equip button squeezes titles to "Tape De…". | The button drops below the text under 560px. |

## States and accessibility

All existing states are kept. Targets stay 44px. The finder keeps its listbox and sibling Save stars, its keyboard model and its row alignment. No motion is added. Colour is never the only signal.

## Acceptance

No sideways scroll at 320 and 390, in both themes; nothing spills out of its sheet; no text is cut part way through a line in the finder; one filled button on This Era.
