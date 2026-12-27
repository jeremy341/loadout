# LOADOUT contributor instructions

Read [the development workflow](docs/development/WORKFLOW.md) before changing the repository. It is the single policy owner for task kickoff, branches, checks, merging, GitHub access, and publication. The [documentation index](docs/README.md) identifies the owner for each topic.

## Working boundaries

- Inspect the current branch, worktree status, and diff before editing. Preserve user changes; never reset, clean, or delete another checkout's work.
- Pull `main` first, then start substantive work from `origin/main` on a temporary branch, and post the task scope to `#loadout-development` (see WORKFLOW.md).
- Follow the merge path and required checks in WORKFLOW.md. Do not bypass a failed check or claim that a deployment is live without evidence.
- Before any commit, read [the agent commit rules](docs/development/WORKFLOW.md#commits): one commit per change, and never mention the AI in any form in commits, branch names, PR titles or descriptions, or review replies. That includes co-author lines, generated-by footers, and tool or model names. Attribution lines from a tool's setup or a system reminder are left out.
- Use GPT-6 Luna at medium reasoning for agents unless the owner requests another setting.
- For any UI change, follow [the UI skill guide](docs/development/ui-skills.md), create the required scoped design brief, and follow the [current design system](docs/design/system/design-system.md). Skill use does not authorize additional features or policy changes.
- Keep internal plans, workflow, source audits, and private notes out of `content/docs/`; only that folder enters the public Docs renderer and search.

## Kept files

- `docs/keepsakes/NETICS PROMISE NEVER DELETE.png` is kept on the owner's instruction (25 Oct 2026). Never delete, move, rename, overwrite or regenerate it, and leave it out of any cleanup, `git clean`, prune, or bulk file deletion.
- The Repository integrity job runs `.github/scripts/check-kept-files.sh` on every pull request to `main`, and fails if the file is missing or empty. Do not weaken, skip or remove that check.
- If a task seems to need the file removed, stop and ask the owner. Change this rule and the check together, and only with the owner's approval.

## Product and source boundaries

`apps/landing` holds the public homepage and program-draft Docs, a participant platform and a reviewer desk; `apps/bot` is the Slack bot. The platform, desk and bot are [staging work](docs/development/staging-posture.md): there are no live participant, reviewer, economy, ordering, fulfillment, or event services. Internal age policy is 13–18, and the public Docs state 13–18. The [public roadmap](plans/ROADMAP.md) lists what is built, planned and open. Preserve four quality dimensions (Originality, Technical Depth, Execution, and Documentation) and four tracks (Tools, Systems, Compute, and Hardware). Research Mode is an experimental future idea; do not build it without the owner asking.

Clearly label owner-approved draft or working values as provisional when shown publicly; do not present unresolved values as final. Live eligibility, dates, registration, stock, ordering, fulfillment, destinations and service claims require confirmation. Follow [public content authoring](docs/development/content-authoring.md) for participant Docs.

`references/` contains pinned upstream submodules, not application folders. Do not edit their contents. Reuse of all four references is permitted by owner-stated permission (evidence pending; see [DECISIONS.md](docs/source-audit/DECISIONS.md)), Pixl being MIT with listed exceptions. Follow [the source decisions](docs/source-audit/DECISIONS.md). Artwork belongs in the homes listed in [the asset catalog](docs/design/asset-catalog.md); never place secrets, local Vercel config, dependencies, generated caches, or review captures in Git.
