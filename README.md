# LOADOUT

LOADOUT is a draft Hack Club YSWS (You Ship, We Ship) program for people who build technical projects. The four tracks are **Tools, Systems, Compute, and Hardware**. The public site explains the proposal; the participant dashboard, reviewer desk, and bot are still for staging and co-organizer testing.

[Project website](https://loadout.dino.icu/) · [Draft program Docs](https://loadout.dino.icu/docs/start)

![LOADOUT homepage: Build your own loadout, ship projects, earn the gear](docs/images/home.png)

The interest form is an RSVP, not registration. Eligibility, prices and levels shown on the site and in the Docs are drafts, and no dates or stock are announced. There is no live account, submission, review, ordering, fulfillment, or event service.

## The idea

Build something technical, journal it, and ship a version other people can try. Approved hours earn Ore for gear and XP in the project's track.

![The four tracks: Tools, Systems, Compute and Hardware](docs/images/tracks.png)

![Draft prizes and their working Ore prices](docs/images/prizes.png)

## Run the website locally

Use Bun 1.3.14 (pinned in `package.json`). The repository does not pin a Node version; see [tool versions](docs/development/SETUP.md#tool-versions).

```sh
git clone https://github.com/jeremy341/loadout.git
cd loadout
bun install --frozen-lockfile
bun run --cwd apps/landing db:generate
bun run dev
```

Open <http://localhost:3000>. The homepage and Docs work without platform credentials. See [local setup](docs/development/SETUP.md) for ports and optional environment settings, and [staging posture](docs/development/staging-posture.md) before testing protected routes.

## Where things live

| Path | Contents |
| --- | --- |
| `apps/landing` | Next.js public site and Docs, plus the staging participant dashboard at `/dashboard` and the staff reviewer desk at `/reviewer` |
| [`apps/bot`](apps/bot/README.md) | Staging Slack bot for help tickets, commands and platform delivery |
| `content/docs/` | Public Docs Markdown; this folder is indexed by the site's Docs search |
| [`plans/`](plans/ROADMAP.md) | Public roadmap: what is built, planned and open |
| [`docs/`](docs/README.md) | Contributor workflow, design, operations, and source audit notes |
| `references/` | Pinned upstream submodules (Pixl, YSWS Template, Stardance, Stasis). Do not edit their contents |
| `assets/` | Editable art sources and generator scripts. Images served by the website live in `apps/landing/public/loadout/` |

Read [AGENTS.md](AGENTS.md) and [the development workflow](docs/development/WORKFLOW.md) before contributing. The workflow lists the lint, typecheck, unit, build and browser checks and explains how to make a change without publishing internal notes. The [design system](docs/design/system/design-system.md) is the UI reference.

## Source references and license

Four upstreams are pinned under `references/`: Pixl, YSWS Template, Stardance, and Stasis. Use `git submodule update --init` to inspect them. Don't initialize recursively; Stardance declares a nested repository that isn't accessible to contributors.

LOADOUT adapts parts of Pixl's landing layout and interactions. The [MIT license](LICENSE) preserves Pixl's notice. The [source audit and attribution](docs/source-audit/ATTRIBUTION.md) spell out the pins, exceptions and what may be reused. The other three are reference materials, not a blanket license to copy code or media.
