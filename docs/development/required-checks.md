# Required CI checks

This is the current workflow contract: the checks a pull request into `main` must pass. `.github/scripts/check_required_checks.py` validates the names against `.github/required-checks.json`, `.github/workflows/ci.yml` and the table below in CI.

<!-- required-checks:start -->
| Lane | Required checks |
| --- | --- |
| `main` | Repository integrity, Landing quality, Landing browser |
<!-- required-checks:end -->

## One lane

Pull requests into `main` are the only path. The development and testing lanes were retired on 2026-11-15; see [the workflow](WORKFLOW.md#merge-path).

## Live settings

GitHub settings live outside the repository. This section records the last readback. It is not proof of current enforcement.

**Stale as of 15 Dec 2026.** The docs refresh did not re-read GitHub settings. The newest readback is 2026-10-11, and the endpoint returned HTTP 403 on 2026-10-18 and 2026-10-19. Treat every enforcement claim below as unverified until someone with an authorised session re-reads it.

- **Last full readback, 2026-10-11.** For `main`: pull requests required, zero required approvals, administrators subject to the rules, no bypass actors, force pushes and branch deletion off. The required status checks listed that day were Repository integrity, Landing quality, Landing browser and Promotion lane. The Promotion lane check belonged to the retired three-lane workflow.
- **Repository options applied 2026-10-11.** Squash merges and merge commits allowed; rebase merges off; merged branches deleted automatically; squash commits take the pull request title with an empty body.
- **2026-10-18 and 2026-10-19.** The detailed branch-protection endpoint returned HTTP 403. Enforcement, approvals, bypass rules, force-push, deletion and freshness settings have not been confirmed since 2026-10-11. Branch heads and workflow files were still readable.
- **Target settings for `main` (owner applies; not verified against GitHub).** Pull request required; zero approvals; required checks as in the table above; force pushes and deletion off; auto-merge allowed; squash merge only; merged branches deleted automatically.
- **Personal-account limit.** GitHub personal repositories cannot restrict pushes to `main` to named write collaborators. Do not add approval gates that only one person can satisfy ([WORKFLOW](WORKFLOW.md)).

Manual follow-up: re-read the detailed protection configuration with an authorised GitHub session before changing protections or asserting that an optional setting is still in force. Confirm that the Promotion lane check is no longer required on `main`.
