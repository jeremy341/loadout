# Quality integrations and current evidence

**Workflow evidence reviewed:** 2026-10-19. Integration observations retain their dates below; this is not a promise that external configuration is unchanged. Detailed live branch-protection settings could not be read (HTTP 403); see [branch protection setup](branch-protection-setup.md). Do not store credential values here.

| Integration | Observed state | Evidence and role |
|---|---|---|
| GitHub Actions | Workflow configuration defines CI for all three lanes. Branch heads observed on 2026-10-19: development `34f0668`, testing `2eee7ef`, main `eb94498`. | Branch endpoints reported the expected check names; the detailed branch-protection endpoint returned HTTP 403, so PR requirements and optional rule settings remain unverified. See [the current check contract](required-checks.md) and [dated settings evidence](branch-protection-setup.md). |
| CodeScene | Last observed on 2026-10-10: connected and advisory. | PR #32 had a successful CodeScene Code Health Review for development from CodeScene Access. It was not a required branch check or approval gate. A green result does not confirm the configured quality profile. The new-file gate then asked for a perfect 10.00 and was to be lowered: see [CodeScene](codescene-setup.md). |
| Codecov | No coverage upload is implemented in CI. | `.github/workflows/ci.yml` defines Landing quality and browser checks on lane pull requests and pushes. Landing quality's lint, typecheck, unit, and build steps run for app-affecting diffs on each lane. Browser shards can skip only when the exact source-lane commit has a recorded successful `Landing browser` check. The workflow contains no coverage-generation or Codecov-upload step; a secret alone would not make coverage operational. |
| Vercel | Combined status for main commit `2c642a9` was success, read on 2026-10-18. | [Vercel deployment status](https://vercel.com/jerry-team1/loadout-ysws/84t7V2uBSPTWPhC8zoKDvQwAUBQq). This is status evidence, not a live visual smoke test. The stable domain and project configuration were last independently recorded on 2026-10-06 in [Vercel preview](vercel-preview.md). |
| Rivet | Last checked 2026-10-10: separate bot repo, public main at `e2d2456`. | Its LOADOUT config then contained a stale website URL and copied Markdown sources. See the [Rivet handoff](rivet-handoff.md). No bot changes were made in this cleanup. |

GitHub branch heads and workflow files were observed on 2026-10-19, but detailed branch-protection settings returned HTTP 403. The last full settings readback is dated 2026-10-11 in [branch protection setup](branch-protection-setup.md). Reread them with an appropriately authorized GitHub session before changing or relying on enforcement. No external setting was changed during this audit.

For new evidence, record the exact commit or PR, result, date, and link. Distinguish configuration, a successful check, and user-visible production behavior.

## Design-debt check

`bun run design-debt` (script: `apps/landing/scripts/design-debt.mjs`) counts patterns the participant platform is moving away from and compares each count with the committed baseline in `apps/landing/design-debt-baseline.json`. It runs as the "Design debt" step of the Landing quality job, right after the unused-files step, and is skipped on the same documentation-only diffs as its neighbours. It is a step, not a job, so `.github/required-checks.json` is unchanged. It has no dependencies.

**Scanned:** `apps/landing/app/_components/platform` (including the platform CSS), `apps/landing/app/(platform)`, and `apps/landing/components`, `features` and `styles/platform` once they exist. Test and spec files are skipped.

| Rule | Counts | Allowed |
|---|---|---|
| `raw-colour` | hex, `rgb()`, `hsl()` and similar literals | Custom properties named `--pf-*` and files named `tokens.css` |
| `font-family` | `font-family` or `font:` that is not a `var(--...)` stack | `@font-face`, token files |
| `shadow-radius` | `box-shadow` and `border-radius` values | Hard shadows with zero blur and offsets of 0, 3 or 6px; radius 0, 2px, 50% or a token |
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
