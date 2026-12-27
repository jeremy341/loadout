# Ship requirements to match Pixl

Owner request, 25 Dec 2026: LOADOUT's ship requirements match Pixl's. Demo address is already required (`demo-required.md`). Journals stay optional.

| Requirement | Blocks | Waits (never blocks) |
| --- | --- | --- |
| Project image (cover) | Uploads on, the project can still be edited, and there is no cover. | Uploads off, or the project is locked, so the cover can't be changed. |
| 1 hour of Hackatime (not Hardware) | The owner's link is healthy, a Hackatime project is mapped to this project, and it holds under 1 hour. | No link, no mapping, or the last sync failed. |
| Mailing address | The address scope is on and Hack Club Auth returned no complete address at the last sign-in. | Scope off, or not reported. |

Data: only a yes or no flag for the address is added to the account. No address form, and the gate never reads or logs an address.

UI: no layout change. The new lines appear in the existing ship checklist. The "Next step" button does not offer a journal entry for these three blockers.
