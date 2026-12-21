# Review desk evidence: GitHub, re-run and flags

**Status:** Scoped implementation brief, 21 Dec 2026.
**Owner decision:** real ships show their commits and README, AI-signed commits and co-authors are marked, reviewers can read the evidence again, and the desk gets more flag kinds (owner, 21 Dec 2026).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [reviewer-orchard-layout.md](reviewer-orchard-layout.md), [reviewer-reship-clarity.md](reviewer-reship-clarity.md).
**Surfaces:** the review page's Commits and README tabs, the evidence sheet above the automated checks, the automated checks card.
**Skills:** the seven UI skills in `docs/development/ui-skills.md` were not available in the session that made this change, so none was loaded.

## Rules

- A real ship on GitHub lists its commits (100 a page, "Load more" for the next), opens one commit's diff and shows the README, read from GitHub. Another host shows "isn't read here: the desk reads GitHub only".
- A commit an AI tool signed keeps its "AI commit" badge; a commit with Co-authored-by lines shows "Co-authors:" and their names, never their addresses.
- The builder's AI declaration counts as AI used for any category but "no-ai", so the undisclosed-AI warning fires only without one.
- "Re-run the evidence" (outline button with the reload icon, a one-line note beside it) sits above the automated checks for a reviewer of the queue, on a real ship waiting for review. It reads the repo, Hackatime and the double-dip check and pre-check again, at most once every 10 minutes per ship, and says which part could not run.
- Flags lead the automated checks card: title, a badge ("Look closely" for serious, "Worth a look" otherwise), one sentence of what to check, and a reason field with Dismiss for a reviewer of the queue. Dismissed flags fold under "Dismissed flags (N)" with who, when and why.

## States

| Surface | State | Shown |
| --- | --- | --- |
| Commits | rate limited, refused, not found | the existing notices, naming the host |
| Re-run | refused or too soon | the page's error flash; done: the success flash |
| Flags | none | nothing; the card hides when it has no flag and no check |

No new components, tokens, fonts, assets or motion: the badges, buttons, inputs, flashes and `hc-details` folds are the existing ones. Each reason field has its own label naming the flag.
