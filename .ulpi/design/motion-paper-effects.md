# Paper stamp and journal tape

This brief extends [Paper platform v2](paper-platform-v2.md) and follows the locked [Field Zine design](DESIGN.md). A builder sees a small rust ink impression after submitting a ship and a strip of matte paper tape on a saved journal card. The marks belong to the same field manual as the hand-cut sheets and pixel headings.

## Ship submission

- The existing review form and server action determine whether the ship was submitted. An accepted submit carries a one-use, project-scoped signal to the existing Ship tab. Pending and rejected submissions show their existing text and controls.
- The submitted view shows a slightly off-square ink frame in the Field Zine heading colour and display type. On arrival from a successful submit, it drops a few pixels and scales down to its paper position over 320 ms with the platform ease-out curve. Ink opacity deepens as it lands. Direct visits, refreshes and the focus page's submitted view show the finished impression.
- The mark occupies its own row beside the readable review status. The text and actions remain in their current reading order. The mark keeps within the paper width at 390px and at larger reading sizes.

## Journal entry

- A saved card in the owner's journal gets matte tape from the upper trailing edge of the card. The strip spans the paper edge and stays within the card width. It uses the paper tokens, not the warning colour. The top margin holds the tape clear of the title, owner actions and photos.
- A card that receives a confirmed-save signal applies its strip in 260 ms with the platform ease-out curve. Only the strip moves. A previously saved card renders the finished strip. The writer preview, pending form and error form keep their existing presentation.
- The add and update actions return the saved entry's ID, and the writer queues it as a one-use marker (`components/effects/tape/saved-journal-entry.ts`) before it returns to the project. The owner's card for that entry takes the marker and plays the strip once. Both markers (this one and the stamp's) expire after 10 seconds, so a marker nobody picks up cannot play later in the session.

## Accessibility and acceptance

Both marks are decorative, hidden from assistive technology and ignored by pointer events. Submission and save messages remain real text. Keyboard actions use the current form controls and focus behavior. The final marks display immediately with reduced motion or the existing pause setting. Animation uses transform and opacity with a single ease-out pass. No bounce, shake, glow or particles.

Check the submitted text and controls with and without the stamp animation, and confirm the tape clears long or wrapped headings and photos at 390px. Check the reduced-motion first paint and normal-motion finish. Run scoped lint, focused specs, one application typecheck, and compare the design-debt counts.
