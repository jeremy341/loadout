# Quality integrations and current evidence

**Code base checked:** the `chore/docs-refresh` base at `306d5f44` (15 Dec 2026). That base is `main` at `30b4da33` plus 55 commits. The checks ran on that base, not on `main`. Each observation keeps its own date below. External configuration may have changed since then. Do not store credential values here.

| Integration | Observed state | Evidence and role |
|---|---|---|
| GitHub Actions | One workflow, `.github/workflows/ci.yml`, runs on pull requests into `main`. Merging into `main` also starts the Nest deploy workflow when it is enabled (see [operations](OPERATIONS.md)). | Required check names are in [required checks](required-checks.md). `.github/scripts/check_required_checks.py` validates them against `ci.yml`. Live protection settings were last read in full on 2026-10-11. The detailed endpoint returned HTTP 403 on 2026-10-18 and 2026-10-19. |
| CodeScene | Connected and advisory. Not a required check and not an approval gate. | PR24 (2026-10-07) and PR #32 (2026-10-10) had successful Code Health Reviews. PR #71 (2026-10-13) failed the new-file gate at 9.69 against the 10.00 it asked for. Open owner decision: see [CodeScene gate](#codescene-gate). |
| Codecov | Not implemented. | `ci.yml` has no coverage-generation or Codecov upload step. A secret alone would not make coverage work. |
| Vercel | Combined status for `main` commit `2c642a9` was success on 2026-10-18. | Status evidence only, not a visual smoke test. Stable domain and project settings: [operations](OPERATIONS.md). |
| Rivet | Last checked 2026-10-10: separate bot repository. | Its LOADOUT config then pointed at an older website URL. The handoff is kept outside this repository. No bot changes were made in this cleanup. |

For new evidence, record the exact commit or PR, result, date, and link. Distinguish configuration, a successful check, and user-visible production behaviour.

## CodeScene gate

CodeScene is a PR maintainability signal. It is not a required branch-protection check and not a substitute for human review. Fix serious regressions a change introduces, and document justified exceptions. Do not run a whole-repository score refactor in an unrelated task.

The owner configured the integration through CodeScene Access. Read the precise quality profile from the project configuration before changing it. A green run does not prove which profile is selected.

**Open owner decision (2026-10-14): lower the new-file threshold.** On PR #71 (2026-10-13) the "New code is healthy" gate failed because a new file scored below 10.00. After two rounds of refactoring the file scored 9.69, with one minor rule left (a function with five arguments where four are allowed), and the gate still failed. The profile is named "The Bare Minimum", yet it asks new files for a perfect score. The owner wants a much lower threshold for the future.

Not done: the threshold is a CodeScene project setting (project 85609, delta analysis configuration), not a file in this repository. No setting has been changed. The owner decides the number; about 8.0 was suggested, since CodeScene treats scores of about 9 and above as healthy. Keep the "Enforce critical code health rules" gate. It found a real problem (a Bumpy Road) that was worth fixing.

**Until it is changed.** A failing CodeScene status never blocks a merge. Fix real findings, because they are usually cheap, but do not spend extra rounds chasing a perfect 10.00. Functions with at most four arguments, small single-purpose functions and no long if-chains avoid most findings.

## Design-debt check

`bun run design-debt` (script: `apps/landing/scripts/design-debt.mjs`) counts patterns the participant platform is moving away from and compares each count with the committed baseline in `apps/landing/design-debt-baseline.json`. It runs as the "Design debt" step of the Landing quality job, after the bot typecheck and before the unit tests. It is skipped on the same documentation-only diffs as its neighbours. It is a step, not a job, so `.github/required-checks.json` is unchanged. It has no dependencies.

**Scanned:** `apps/landing/app/_components/platform` (including the platform CSS), `apps/landing/app/(platform)`, and `apps/landing/components`, `features` and `styles/platform` once they exist. Test and spec files are skipped.

| Rule | Counts | Allowed |
|---|---|---|
| `raw-colour` | hex, `rgb()`, `hsl()` and similar literals | Custom properties named `--pf-*` and files named `tokens.css` |
| `font-family` | `font-family` or `font:` that is not a `var(--...)` stack | `@font-face`, token files |
| `shadow-radius` | `box-shadow` and `border-radius` values | Hard shadows with zero blur, offsets of 0, 3 or 6px and spreads of 0 to 3px; radius 0, 2px, 50%, `inherit`, `initial`, `unset` or a token |
| `breakpoint` | media-query widths | 360, 370, 560, 639, 640, 700, 800, 820, 900, 1024, 1080, 1100, 1359, 1360, 1420 |
| `z-index` | numeric `z-index` | -1, 0, 1, 2, 10, or a token |
| `ambient-motion` | infinite CSS animation, `requestAnimationFrame`, canvas | `components/brand/` |
| `status-colour` | a colour literal in an error, success, warning or similar rule | Semantic tokens (`--pf-err`, `--pf-ok`) |
| `brand-import` | imports of `components/brand` | Importers under `components/brand/` and `components/shell/`, and the files listed in `components/brand/allowed-importers.mjs` (ESLint enforces the same list and also bars `components/ui` outright) |
| `signage` | `text-transform: uppercase` with `letter-spacing` in one rule | `components/brand/`, `components/ui/Label*` |

A literal can count under more than one rule (a raw red inside an error rule is both `raw-colour` and `status-colour`). The allow-lists live as constants at the top of the script; changing one is a design decision and goes through the design system doc.

**Commands** (run from the repository root; `apps/landing` has the same script):

```powershell
bun run design-debt                      # check; exits 1 if any count rose
bun run design-debt -- --list raw-colour # file:line for every finding of one rule
bun run design-debt -- --update          # lower the baseline to today's counts (never raises one)
```

The report prints a table of baseline, current and change per rule, plus the files with the most findings. A cleanup change lowers the baseline in the same commit with `--update`. After several branches that each change the platform merge, regenerate the baseline once with `bun run design-debt -- --update` on the merged result and commit it; a rule that rose in the merge fails until it is brought back down. The scanner has unit tests in `apps/landing/scripts/design-debt.test.ts`, which run with `bun run test`.
