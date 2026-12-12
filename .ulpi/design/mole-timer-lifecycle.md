# Homepage mole timer lifecycle

**Status:** Implemented on the audit branch. This is an internal cleanup; existing visual and behavior decisions remain authoritative in [`mole-record.md`](mole-record.md) and the [design system](../../docs/design/system/design-system.md).

## Design read

Keep the homepage's industrial field-manual identity and the existing pixel mole. This work changes how completed one-shot timers are tracked; it does not change the mascot's appearance, timing, interaction, or page layout.

## Surface and component

- **Surface:** public homepage, decorative mascot at the bottom of the page.
- **Component:** `app/_components/mole/Mole.tsx` and its `MoleEngine` timer owner.
- **Purpose:** schedule occasional appearances and short-lived decorative effects while allowing hide, unmount, and preference changes to cancel work still pending.

## States and interaction

1. A timeout is pending and its ID is retained so teardown can cancel it.
2. Its callback runs once; the ID is removed from the live registry before the callback executes.
3. Hide or engine teardown cancels and clears only the remaining pending IDs.
4. Appearance scheduling, effect timing, and state-machine behavior stay unchanged.

## Responsive and accessibility constraints

- No layout, artwork, hit area, or responsive rule changes.
- The mascot remains decorative and hidden from assistive technology.
- Reduced-motion and paused-motion paths remain unchanged.
- Existing interaction and focus behavior remain unchanged.

## Acceptance criteria

- A fired timeout is absent from the engine's live timer registry.
- A pending timeout remains cancellable by hide and teardown.
- A focused regression test covers completion bookkeeping. Cancellation on hide and teardown is not covered by a test.
- No dependency or public product behavior changes.
