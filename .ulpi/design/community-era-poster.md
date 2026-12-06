# Community, This Era: layout

Status: owner request, 5 December 2026. Branch `feature/participant-paper-v2`. New layout, the Era meter colour and one short power-on; no illustration, and no change to figures or routes. The owner also removed the 14-day minimum (5 December 2026): an Era is ready as soon as its goal is hit, and the owner advances it whenever they choose. A first attempt added a pixel town picture; the owner asked to remove the picture and keep the colours and animation.

## Problems with the old page

- The Era read as a small text block.
- Shared goals sat in a narrow column, so three goals wrapped into two rows and left a hole.
- Next up buried the date in one line.

## Layout (owner approved a mock-up, 5 December 2026, after seeing how Pixl's Core Vault is arranged)

1. **Era panel**, left-aligned: "This Era", the name, "n more to hit the goal", the total "of n Era Points, from everyone", and a 28-cell meter.
2. **Your part** (the viewer's Era Points from approved hours, the +10% Ore note, Start a project) beside **When the goal is hit**, a sealed box that reveals nothing.
3. **Latest power added**: the three projects that added Era Points most recently, newest first. A feed, not a ranking.
4. How Eras work, Ideas, Next up, Shared goals without the goal that repeats the meter, News.

No earlier Era, next Era or stage count anywhere. "Your part" and the feed read approved project time from the database; the community total is still the sample figure. The ship form has no Era box yet, so the bonus is written in the future tense.

## Colour and motion

`--pf-era-meter` fills the 20 points cells, the goal cells: gold on graphite, rust on paper. Once per page load the filled cells light one after another in under 1.5 seconds, stepped, no bounce or glow; off under reduced motion and Pause motion. This is a fourth effect beyond decision 9 in the paper brief.

## Acceptance

`e2e/community.spec.ts` passes, `bun run design-debt` does not rise, and the page has no axe violations at 1440 and 390 in both themes.
