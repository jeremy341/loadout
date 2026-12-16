# Mole record: Orry the Maulwurf

Record of the homepage mascot as built. The design system and the code are current. Every number lives in `apps/landing/app/_components/mole/tuning.ts`; where this record and that file differ, the file wins. Last checked against the code on 15 Dec 2026.

Binds to: [DESIGN.md](DESIGN.md), the [design system](../../docs/design/system/design-system.md), and [brand-and-type-record.md](brand-and-type-record.md) (the hand cursors). The mascot is meant to become LOADOUT's main character and later its onboarding guide. Only the homepage part is built.

## Design read

A landing page for teenage builders with a mining theme (Zeche, Revier, "Glück auf"). A mole in a miner's helmet is the obvious inhabitant of the shaft, and "Maulwurf" is also the German word. A small creature with moods is what makes a page feel made by a person.

Counterfactual test: a generic floating assistant could sit on any site. A pixel Maulwurf with the LOADOUT helmet, who digs up through the footer and gets grumpy when petted too much, belongs to this one.

The mole is play, not content. It never carries information, never blocks anything, and is easy to hide for good.

## Where he is

- Orry lives along the bottom of the screen. He turns up soon after the page loads, stays a while, runs back and forth along the bottom, digs down and comes up somewhere else, and leaves for a break before the next visit.
- First turn-up is 3 to 6 seconds after load. The next one is 8 to 20 seconds after he leaves. He turns up by popping out of the ground in a spray of dirt, running in from an edge, or peeking out of a mound.
- A stay lasts 40 to 90 seconds. About one settle in five digs down and tunnels under the ground, then pops up elsewhere on the bottom edge. At the end of the stay he digs down and leaves.
- Only a real pointer movement counts. A still pointer never pets him, even when he runs under it.
- He is a fixed layer over the page, above the Docs tab and below the nav and the film grain. The layer lets every pointer event through; only his own box takes the pointer.
- He stands on the bottom edge, feet on row 60 of his frame. Size is 2x on screens 640 px wide and up (128 px), 1x below.
- He stops while the tab is hidden. When you come back after a minute he waves.
- Docs and the 404 page have no mole.

## Model

```
pointer, page and time events -> gesture classifier -> mood meters -> stage -> state machine -> beats (animation, movement, effects, cursor)
```

Each step only talks to the next. The classifier knows nothing about moods, and the meters know nothing about sprites. Mood changes are events (`stage-changed`, `gesture`), not values read every frame.

## Interactions

| # | Interaction | What you do | How it feels |
|---|---|---|---|
| 1 | Notice | Move the pointer near him | He looks at you in eight directions and keeps looking for a good while. The first time in a visit he also waves. |
| 2 | Poke | One quick tap | A small surprised hop and a tiny heart. |
| 3 | Tickle | Two taps within 0.4 s, or three within 1 s | He laughs and squirms for 1.5 seconds. It feeds affection. |
| 4 | Pet | Move slowly over his head and helmet, in any pattern. The body does not count. | Hearts, then bliss, then "that's enough". |
| 5 | Scribble | Fast or jittery movement inside him | Annoying, not petting. He backs off and complains. |
| 6 | Pinch | Press and hold still on him | Ow, cheek stretch, then he tells you off. |
| 7 | Pick up | Press and drag | He dangles, amused at first. |
| 8 | Swing | Move him side to side while held | He swings with the pointer and giggles, until it is too much. |
| 9 | Shake | Reverse direction fast while held | Queasy, then dizzy. |
| 10 | Drop | Let go | A fall, then a landing and a reaction that depends on how you treated him. |
| 11 | Throw | Let go while moving fast | He flies in an arc, bounces off the floor and walls, and ends up dazed or delighted. |
| 12 | Play | Move the pointer steadily along the bottom, away from him | He runs after it, and when it stops he stops and gets excited. |
| 13 | Charge | Move fast straight at him | He flinches, then scurries away. Nothing is held against you. |
| 14 | Stare | Hold the pointer still near him for 5 seconds | He gets suspicious, then bored, then looks away. |
| 15 | Click near him | Click the page beside him | He looks at the spot. If it is a link he looks at you with raised brows. |
| 16 | Switch theme | Use the theme toggle | He squints at the light, or blinks at the dark. |
| 17 | Open the Docs | Pull or click the Docs tab | He digs down so nothing covers the Docs, and comes back when they close. |
| 18 | Come back | The tab was hidden for a minute or more | He waves hello, then carries on. |
| 19 | Hide mascot setting | Turn "Hide mascot" on or off in the Accessibility panel | The keyboard route to switch him off. |

### The exact rules

| Gesture | It counts when | It does not count when |
|---|---|---|
| Notice | The pointer is within 520 px sideways and 480 px up or down (mouse only). His head turns only after the pointer has been in the new direction for 0.6 s. | The pointer sits on him (that is petting or poking). |
| Poke | Button down and up within 250 ms, moved less than 6 px. | A longer press (a pinch). |
| Tickle | Two pokes within 0.4 s, or three within 1 s. | A fourth poke within 1.5 s (poke spam). |
| Pet | Inside the body box, no button, speed 80 to 700 px/s, for 350 ms or more with at least 60 px of travel. Direction changes do not matter, so circles count. | Standing still, crossing him once, or moving over the speed band. |
| Scribble | Inside the body box and above 1,000 px/s, or a path more than 5 times longer than the distance covered in 0.3 s at over 600 px/s. | A slow, steady pass. |
| Pinch | Button down in the body box, moved less than 6 px, for 500 ms or more. | A press that moves more than 6 px (a pick-up). |
| Pick up | Button down, then more than 8 px of movement (12 px on touch). | |
| Swing | Held, moving horizontally at 140 to 500 px/s. | Faster (a shake). |
| Shake | Held, direction changes faster than every 120 ms at over 500 px/s, in a sliding 1.2 s window: light is 3 reversals, strong 6, violent 9. | Slow carrying. |
| Throw | Released while moving faster than 900 px/s. The release speed and angle become his launch. | A slow drop. |
| Play | The pointer is in the bottom 35% of the viewport, moving 200 to 900 px/s for 0.6 s, and not pointing at him. | Fast moves at him (a charge). |
| Charge | Above 1,600 px/s, ending within 260 px of him but outside the body box. | Fast movement inside the body box (a scribble). |
| Stare | The pointer is within 300 px and moves less than 40 px/s for 5 seconds. | |
| Click near him | A click or tap within 400 px of him, not on him. | A click on him. |

Touch has no hover, notice, stare, play or charge. A drag always picks him up, a long press is a pinch, a quick tap is a poke, and there is no petting by finger drag. Only the first finger counts while he is held.

The body box is the middle 70% of the frame's width, from just under the helmet to the feet. Petting counts on the head and helmet only.

## How he feels

Two meters from 0 to 100, in `mood.ts`.

**Affection** rises when he is treated kindly and falls when you stop.

| Source | Change |
|---|---|
| Pet | +8 a second while it lasts |
| Poke | +5 (at most one every 0.4 s) |
| Tickle | +12 |
| Play | +4 a second |
| Jump for joy (gentle carry, then drop) | +10 |
| Nothing happening | −3 a second, after 1 second |

Stages, each held at least 6 seconds before the next: **none** (below 5), **happy** (5 to 25: wiggle, small hearts), **bliss** (25 to 70: laughing, big hearts), **overjoyed** (above 70: one hop, then pride, then bliss again).

**Irritation** rises when he is pestered and falls slowly.

| Source | Change |
|---|---|
| Scribble | +12 a second |
| Pet after affection has been at 70 or more for 10 seconds ("that's enough now") | +5 a second |
| Pinch | +14 when it starts, +6 a second after that |
| Poke spam (a fourth poke within 1.5 s) | +8 each |
| Strong shake | +4 a second |
| Violent shake | +8 a second |
| Held past the amused phase | +2 a second struggling, +4 a second angry |
| Dropped after a violent shake | +15 |
| Pet, poke, tickle or play | −2 a second (it soothes him) |
| Nothing happening | −2 a second |

Stages, each held at least 10 seconds. A stage only goes up while a source has been active in the last 1.5 seconds: **calm** (below 20), **wary** (20 to 40: a glance and one head shake), **annoyed** (40 to 60: anger marks, he turns away and shuffles off), **angry** (60 to 80: puffs, a stop cursor, an exclamation mark), **furious** (80 and up: stomps, then storms off). In the first 10 seconds of a petting session he does not go past wary unless you scribble, so a short rub never makes him angry.

If every source stops for 3 seconds, he calms down one stage every 10 seconds.

**Grudge** is the only long memory. A storm-off sets a flag for 2 minutes. During it, irritation rises 1.5 times as fast and he skips the amused phase when picked up.

**Habituation.** The third time in 30 seconds that the same reaction plays, it plays at 60% of its length. The fifth time, it plays at 30%, with another variant if there is one. Variants come from a shuffled bag, so the same one never plays twice in a row.

### What this means in time

| What you do | How he reacts |
|---|---|
| Gentle petting, non-stop | Hearts at about 1 second, bliss at about 8. Kept up, he reaches "enough" at about 40 seconds, wary at 50, annoyed at 70, angry at 90, furious at about 110. He storms off close to 2 minutes in. |
| Scribbling | Wary in 2 seconds, annoyed in 12, angry in 22, furious in about 32. |
| Pinching | Ow at 0.5 s, wary at 2, annoyed at 12, angry at 22. A pinch held for 1.2 s or more, or any pinch while he is angry, ends with a swat at the pointer. |
| Poking | Fine, and tickling is better. Four quick pokes make him annoyed. |
| Holding him | Amused for 6 seconds, confused for 2, struggling for 5, angry for 6, tired for 6, then limp. |
| Swinging | Giggling, a little faster the harder you swing. |
| Shaking | Panicking at once. Queasy after 1.5 seconds of strong shaking, dizzy after 3 of violent. |

## Priority

From highest to lowest. A higher one can interrupt a lower one, never the other way round.

1. **Held**, and the fall, throw, landing and dazed sequence that follows.
2. **Pick-up and pinch starting.** A press interrupts almost anything. Only the first 0.15 s of popping out and digging in cannot be interrupted.
3. **Mood reactions** (furious, angry, annoyed, wary, bliss, happy, tickle).
4. **Reactions to the pointer and page** (flee, play, notice, stare, click near, theme switch).
5. **Standing around** (running, digging, sniffing, yawning, sleeping).

**Sequences are committed.** Once a reaction starts, it plays to its end. A lower-priority event during it is dropped, or queued once and played afterwards if it is still true 2 seconds later. Mood meters keep updating underneath, but a stage change that would show a new reaction waits until the sequence ends. Only being picked up, or the footer button, interrupts a committed sequence.

Committed: poke, tickle, stomp, swat, sulk, landing, the hop for joy, the dazed sequence, the wave, a dig down and up, and a play dash. Not committed: standing around, looking at the pointer, running to a spot.

## Beats

Every reaction is built from beats: anticipation (a short pose that says something is about to happen), action, reaction, and settle. Each beat holds for its own time, not one frame rate for the whole animation. The durations below are `TUNING.beat`.

| Sequence | Beats (seconds) |
|---|---|
| Poke | surprised 0.6, then smug 0.6 |
| Tickle | laughing squirm for 1.5 s, then happy |
| Pet, happy | wiggle, a small heart every 0.8 s |
| Pet, bliss | blissful, laughing now and then, a big heart every 0.8 s |
| Wary | a glance at the pointer, head shake, back to what he was doing |
| Annoyed | the grumpy face, then he shuffles off |
| Angry | puff, facepalm, furious: 0.7 s each (2.1 s in all) |
| Furious | stomp, two rounds (2.4 s), then his back turns (2.0 s), then the storm-off |
| Pinch | squish 0.5 s, ow 0.9 s, then stretch and squish alternating while held; a cheek rub on release |
| Held | grabbed (the exclamation mark lands), a dangle that follows the pointer, a sparkle every 0.7 s while amused, a question mark when confused, struggling |
| Swing | the dangle follows the pointer, and a giggle when he passes the middle |
| Short landing | squash 0.4 s |
| Big landing | flat 0.6 s, impact lines 1.0 s, squash 1.4 s |
| Joy (hop for joy) | crouch, launch, kick up, helmet pops, kick down, soft landing, then the cheer to 3 s |
| Dazed | dazed 1.4 s, shakes his head 1.2 s, rubs the bump 1.1 s, gets up 1.2 s |
| Run | 6 frames at 12 fps; a dust puff on the first step; 0.15 s to speed up and 0.2 s to stop; a flip pause when he turns |
| Dig, sink, pop out | the existing frames and dirt effects stay as they are (owner decision, 15 Oct) |
| Wake from sleep | startled or grumpy looks for 1.8 s |

Only the beats that carry meaning have a floor: a unit test checks that none is shorter than 0.35 s.

Everything above is interruptible by a new gesture, except the committed sequences. The response budget is 100 ms for the first visible change. A press reacts in 80 to 120 ms and a release settles in 200 to 300 ms.

## Movement

- He only runs. One run cycle at 12 fps, at 140 px a second per unit of scale. He flips direction only at the start of a run.
- Rhythm: a run of 220 to 700 px (1 to 4 seconds), then a pause of 0.6 to 2 seconds with one small idle action (look, sniff, yawn, a grin). Every third pause is something bigger: dig and come up elsewhere, a mood frame, or sleep.
- He keeps 20% of his size away from each edge, except when entering or leaving. Held, he is damped against the edges like a rubber band. Thrown, he bounces.
- Mood changes where he goes:
  - **Happy or bliss:** he follows the pointer along the bottom, 100 to 200 px away, and never covers it. He stops after 8 seconds of the pointer not moving, or when he gets wary.
  - **Wary:** he keeps 250 px away.
  - **Annoyed or angry:** he moves off after each warning (one 150 px run), then turns to face the pointer.
  - **Furious:** he storms off the nearest edge.
- **Curious walk:** a pointer low on the screen for 3 seconds, 150 to 600 px away. He runs to 120 px from it and sniffs, at most once every 12 seconds, and never when irritation is above 20.
- **Sleep:** he only dozes when the pointer has been still for 15 seconds and he has been idle for 8, with a 25% chance at each decision. Drowsy lasts 1.8 s, then he sleeps. The pointer does not wake him; he wakes on his own after 25 s with a yawn.
- **Tapping him asleep** climbs a ladder, counted within 10 seconds of each other: one tap startled, then he drops off again; two grumpy, then he drops off again; three angry (puffs, then sulks) and awake. Each tap adds 12 irritation. Being picked up wakes him at once.
- **Docs open:** he digs down at once and comes back 1.5 seconds after they close.

## Falls, held and thrown

- A long fall, or a violent shake, gives the dazed sequence, then he stomps and runs away.
- Shaken, or already angry: he puffs and sulks.
- A gentle drop while he is fond of you (bliss or overjoyed): a hop for joy.
- Any other fall: he stands up, stomps, then runs 350 to 650 px along the bottom, away from the pointer, and carries on. He does not leave the screen. A real storm-off (furious) is separate.
- A drop, even a long one, lands with a squash and does not bounce. Only a thrown Orry bounces: release above 900 px/s, up to twice, and only above 700 px/s.
- Held and shaken, he shows the panic pose at once (with an exclamation mark, sweat and a small tremble). A strong shake for 1.5 s makes him queasy, a violent one for 3 s makes him dizzy. He is flung about with the pointer, swinging left and right.
- A dropped stage counts once: the drop records the irritation stage it reacted to, so one fall gives one recovery.
- Sequences started by a pick-up are reset.

## Effects

Each effect has a trigger, a rate limit, and a shared cap of 6 on screen. Dust and dirt repeat freely because they are small. Hearts, anger marks and question marks are rationed, because they carry meaning. With reduced motion only the static heart and the exclamation mark show.

| Effect | Fires when | Rate limit |
|---|---|---|
| Small heart | Poke, tickle, petting (happy) | One every 0.8 s |
| Big heart | Bliss or overjoyed | One every 0.8 s |
| Sparkle | Amused while held or swung | Every 0.7 s (0.35 s when swung hard) |
| Question mark | Confused while held; click near him on a link | Once per phase |
| Exclamation mark | Grabbed, pinched (start), charged at, woken, theme switch | Once per event |
| Sweat drop | Struggling, tired, queasy | Every 1.2 s |
| Anger mark | Annoyed, angry, stomping | Every 1.2 s (0.5 s when angry), at most 2 on screen |
| Zzz | Sleeping | Every 1.5 s |
| Dust | Landing, a bounce, the first step of a run, fleeing, storming off | Once at the start; every 0.25 s while fleeing or storming |
| Dirt | Digging | Every 0.22 s while digging, every 0.14 s underground |

Stars, motion marks and question marks that belong to a frame are drawn in the frames, not as code effects.

## Frames in use

The atlas has 184 frames in twelve sheets, and the effects use 19 frames at 32 px. The single poses below are wired into the reactions:

| Frame | Pose | Where it plays |
|---|---|---|
| D11 | Panicking, arms up | The first 0.2 s after he is picked up |
| E14 | Back turned | The start of a sulk, then grumpy |
| B11 | Gritted teeth | The third beat of mad |
| B12, K11 | Worried, trembling lip | The wary stage; a look after a sulk |
| B4, B14, K13 | Content, blushing, shy | The bliss cycle and the look when petting stops |
| B3 | Laughing eyes | Every third beat of a tickle |
| B16, G11 | Squint, half-lid | The second and third beats of the stare |
| G5, G6 | Hands over his face | The annoyed stage (facepalm) |
| G12, I7, I10, I11 | Arms up, cheering | After the hop for joy, with I8 at the top of the hop |
| I12 | Shrug | An idle fidget |
| I13, I14 | Ducked, startled | The flinch when the pointer charges; waking from sleep |
| L6 | Arms up in the air | A thrown Orry who is not cross |
| L7, D12 | Impact lines, then flat | A big fall: impact, then flat, then the dazed sequence |
| I15, I16 | Digging sideways | Half of the times he leaves for good |
| B13, G7, G8 | Head turn, glance | Idle fidgets |
| A9 to A12 | Leaning-forward run | The scurry after a fall and the flee |

The old walk cycles (A1 to A8, H1 to H8, J1 to J8), the spare near-duplicates, and the frames that were cut from the atlas are blanked by `assets/editable/mole/cut-frames.cjs`, so frame numbers do not change.

Facts that a change must respect:
- Annoyed shows the grumpy face (B10) and the facepalm. There is no separate annoyed face and no hurt look.
- E1 draws a hand, which would clash with the real cursor, so it is not used.

## Cursor

The cursor changes on the first movement over him, before the gesture is confirmed:
- the open hand when he can be grabbed, the fist when he is held;
- the flat petting hand while petting; the heart hand in bliss and overjoyed;
- the pinching hand while pinching; the shaking fist while shaking;
- the stop hand when angry or furious;
- the thumbs up right after a hop for joy.

Pinch uses Kenney tiles 0175 and 0178, recoloured the same way as the Docs hands. The petting, heart, stop and thumbs-up cursors are our own drawings in the same two colours.

## What he responds to, by state

| State | Tap | Stroke his head | Press and hold | Charge at him | Stare or gaze | Pick up | Scribble |
|---|---|---|---|---|---|---|---|
| Awake: idle, run, look | poke, tickle, spam | pets him (refused when angry or furious) | pinch | flinch, scurry | he looks, follows, stares | yes | annoys him |
| Petting | pokes | continues; refused once angry | pinch | flinch | ignored | yes | annoys him |
| Drowsy or asleep | a tap, on the ladder | nothing | nothing | nothing | nothing | yes | annoys him |
| Any sequence | ignored | ignored | ignored | ignored | ignored | yes, except while sinking, popping out or underground | still annoys him |
| Held | not applicable | not applicable | not applicable | not applicable | not applicable | he is held | the shake counts |

## Accessibility and devices

- He is decoration. Nothing on the page depends on him, and he is hidden from assistive technology. The way to switch him off from the keyboard is the "Hide mascot" setting in the Accessibility panel (`apps/landing/app/_components/Accessibility.tsx`, `preferences.hideMascot`).
- **Reduced motion:** he never turns up on his own and never runs (the scheduler does not start while reduced motion is on). A forced show (`?mole=1` or `?mole=pop`) brings him out standing still, as one frame. He can still be poked, petted and picked up, with static poses, a static heart and an instant drop. Sequences that are all motion become a single pose held for the same time.
- **Touch:** he is 1x (64 px). The hit area is at least 44 px. A drag picks him up and stops the page scrolling from his box. A quick tap pokes, a long press pinches. Only the first finger counts. Nothing relies on hover. `touch-action: none` applies to the mole only.
- **Pointer capture** while he is held, so fast moves do not drop him.
- **Light and dark:** the mole is the same in both themes. It is not recoloured.
- **Flashing and speed:** nothing flashes. Nothing moves faster than his normal run except a fall, a flee from a fast pointer and the storm-off, and none of that carries meaning.
- **Contrast:** the mole never sits over text for long, and it can be moved or hidden.

## URL options

For the owner and for tests: `?mole=1` shows him after a second (any kind of arrival). `?mole=pop` always pops him out of the ground. `?mole=0` keeps him away. `?speed=8` runs his moods and the long holds 8 times faster; his movement and animation stay real time.

## Art

- Drawn by an image model from the prompts in `assets/editable/mole/PROMPTS.md`, then cleaned: the magenta background keyed out, each sprite found as its own shape, shrunk to 64 px with a box filter, anchored to the ground line, and locked to one 22-colour palette.
- Two atlases: `apps/landing/public/loadout/mole/mole.png` (640 by 1280) and `fx.png` (256 by 96). `assets/editable/mole/build-atlas.cjs` rebuilds them from the cleaned frames, and `slice-sheets.cjs` makes the frames from the sheets. `clean-frames.py` tidied the 64 px frames onto the pixel grid on 7 Dec 2026 (despeckle, one-pixel outline, claws and hands untouched).
- The outline is not a strict one pixel in every pose, and poses wobble a little from frame to frame. Redrawing the key frames by hand would fix that. The walk is the weakest part: the engine adds a one-pixel hop on each step. A hand-drawn touch-up is recommended.

## Owner decisions

Answered on 15 Oct 2026:
- He follows and plays with the pointer when he is happy.
- A committed sequence is not cancelled or overridden by other things.
- Looking at the pointer lasts a solid while.
- Petting does not make him angry after a couple of seconds, and phases last longer.
- The existing dig and ground effect stay.

Still open (not decided; do not treat as settled):
1. How long of non-stop gentle petting before he storms off. The code gives close to 2 minutes.
2. Whether scribbling counts as fast mad. The code says yes.
3. How long a storm-off lasts. The code gives 60 to 100 seconds away, then a 2 minute grudge.
4. Whether he should dig down when the Docs open and wave when you come back. The code does both.
5. Whether he should be thrown across the screen, or only dropped. The code allows a throw that bounces twice.

## How it is built

- `engine.ts`: one state machine and one animation frame loop, which runs only while the mole is on screen. It writes a transform and a background position. React does not re-render for the mole.
- `Mole.tsx` hosts the elements. `frames.ts` names the animations. `mole.css` positions and scales it.
- `gestures.ts` is the gesture classifier, pure code. `mood.ts` holds the two meters and the stages. `tuning.ts` holds every number.
- The hide setting is in `apps/landing/app/_components/Accessibility.tsx`. Its state reaches the engine through `preferences.hideMascot`.
- Effects are small elements animated with the Web Animations API and removed when done.
- Tests: `gestures.test.ts`, `mood.test.ts`, `tuning.test.ts`, `frames.test.ts`, `engine-timers.test.ts` (the one-shot timers), and `apps/landing/e2e/mole-body.spec.ts` and `mole-mood.spec.ts`.

## One-shot timers

Each one-shot timer is tracked and cleared once. `engine-timers.test.ts` covers the contract. This is the lifecycle rule that the old mole-timer brief (removed; see git history) held.
