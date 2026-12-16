# LOADOUT public landing

This Next.js app holds the public homepage, the public Docs, and the staging participant platform and reviewer desk.

- **Public site.** The homepage is built from `app/_components/home`. The Docs are at `/docs`.
- **Docs source.** `content/docs/*.md` is the Docs source. The filename sets the URL. Frontmatter sets the title, group, order and status. Pages are built at build time, and search runs in the browser over reviewed public text only.
- **Staging platform.** The participant dashboard (`/dashboard`) and the staff reviewer desk (`/reviewer`) run here against PostgreSQL. They are staging work. No live service runs behind them.

## Commands

```sh
bun run dev                   # local server on http://localhost:3000
bun run build && bun run start
bun run lint
bun run typecheck
bun run test
bun run test:e2e              # starts its own server on port 3001; two workers by default (CI sets `LOADOUT_E2E_WORKERS=1`)
```

`bun run capture` writes desktop and mobile screenshots to `.impeccable/review/final/` while a local server runs. That folder is git-ignored.

## Environment

`.env.example` lists the settings the app reads. Most are optional. `DATABASE_URL` is needed for the platform and for the database-backed tests. See [local setup](../../docs/development/SETUP.md#environment-names) for the names and what each one does.
