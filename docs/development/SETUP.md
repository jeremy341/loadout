# Local contributor setup

[WORKFLOW.md](WORKFLOW.md) contains the complete non-recursive clone and branch procedure. All four reference repositories and tracked design images come from that checkout; do not manually duplicate them into application code.

## Application

Use Bun 1.3.14 from the repository root:

```powershell
bun install --frozen-lockfile
bun run dev
```

The local site defaults to http://localhost:3000. Docs are at /docs/start. Stop with Ctrl+C. If that port is busy, use `bun run --cwd apps/landing dev --port 3002`.

Lint, typecheck, unit, build and browser commands are listed in WORKFLOW.md. Browser tests normally start their own server on 3001; LOADOUT_TEST_PORT overrides the port and LOADOUT_TEST_BASE_URL overrides its address. CI runs the browser suite against `next dev`, one worker per shard, because the local test accounts it signs in with are disabled in a production build.

A local unsharded run defaults to two workers and `next dev`. `LOADOUT_E2E_WORKERS` overrides the worker count, but several specs mutate one shared seeded account, so higher counts need those specs isolated first. `LOADOUT_TEST_PROD=true` builds once and serves that build instead (`bun run build && bun run start`): the start is slower, but a long run avoids compiling every route on first use. `LOADOUT_E2E_MATCH` limits the run to named specs, and `LOADOUT_TEST_REUSE_SERVER=true` reuses an already-running server on the same port.

## Environment names

Optional public configuration is documented in `apps/landing/.env.example`; local private files are ignored.

| Name | Purpose |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string. Required for the platform, sign-in and the database-backed tests. The homepage and Docs work without platform credentials. |
| NEXT_PUBLIC_LOADOUT_SITE_URL | Valid HTTPS origin for metadata/indexing configuration. |
| NEXT_PUBLIC_LOADOUT_JOIN_URL | RSVP destination; defaults to the public interest form. |
| NEXT_PUBLIC_LOADOUT_LOGIN_URL | Optional confirmed login destination; leave unset while unavailable. |
| NEXT_PUBLIC_LOADOUT_COMMUNITY_URL | Optional confirmed community destination. |
| LOADOUT_ALLOW_INDEXING | Indexing only when true with a valid origin; Vercel previews remain excluded. |
| LOADOUT_PLATFORM_PASSWORD | Optional shared admin password required before Hack Club Auth. When set, the sign-in page asks for it and `/api/auth/hackclub/start` checks a 7-day HMAC unlock cookie; unset disables the gate. |
| LOADOUT_ADMISSION_REQUIRED | Participant-write admission gate. Unset or any value other than true leaves this new gate off in staging; set to true before a real pilot. |
| LOADOUT_PILOT_COHORT_EMAILS | Optional comma-separated email allow-list used when admission is required. Unset or blank means no cohort allow-list. |
| LOADOUT_CUSTOM_ORDERS_ENABLED | Off unless exactly `on`. Opens the staged Custom Orders request, review, quote, and acceptance workflow. |
| LOADOUT_SEED_DATABASE | Required by the seed scripts (`scripts/seed-*.ts`): must repeat the database name in `DATABASE_URL` (`loadout_dev` locally). The seeds also refuse any host other than `localhost`, `127.0.0.1` or `::1`. |
| LOADOUT_SEED_ALLOW_HOST | Optional single extra database host the seed scripts accept, for a throwaway database only (CI names its `postgres` service). |

The homepage and public Docs settings are existing, not new Docs credentials. Markdown and search need no secret or external search service.

### Participant admission gate

LOADOUT_ADMISSION_REQUIRED is off by default in staging. Before a real participant pilot, the owner must set it to true. With the gate on, participant writes require stored verified eligibility and, when LOADOUT_PILOT_COHORT_EMAILS is configured, an email match in that list. A blank cohort variable means that no cohort list is configured. The gate does not stop sign-in; the participant account page and sign-out remain available.

### Optional platform password gate

`LOADOUT_PLATFORM_PASSWORD` is optional and off when unset or blank. When set, `POST /api/auth/platform-gate` accepts the shared password (same-origin, rate limited per IP) and sets a 7-day unlock cookie. After that the person still signs in with Hack Club Auth as usual. The gate covers only the platform sign-in; the public homepage and Docs stay open with or without it. Keep the value in the ignored local env file or the host's environment settings, never in Git, logs or chat. Working note (20 Nov 2026): the gate is a pre-launch access control, not a confirmed live-service claim.

### Hackatime participant link

The participant link stays off unless `HACKATIME_LINK_ENABLED` is exactly `on`. Before enabling it, the owner must get Hackatime's current OAuth contract and supply the client ID and secret, exact registered callback URI, authorization and token endpoints, user-info endpoint, account-ID field path in that response, and approved scopes. These values have no code defaults; the UI remains “not connected” while any required input is missing. If Hackatime offers a token revocation endpoint (RFC 7009), set it as `HACKATIME_OAUTH_REVOKE_URL`: account erasure revokes the stored grant there after deleting the tokens. Set `HACKATIME_OAUTH_PKCE` to `on` only if Hackatime confirms S256 PKCE support. Keep the existing `LOADOUT_PII_KEY` configured so per-user tokens can be encrypted. During key rotation, set the former key as `LOADOUT_PII_PREVIOUS_KEY`; keep it until each linked account has synced and its token ciphertext has been rewritten with the current key. No provider values belong in this repository.

## Windows notes

A sandbox may report stale gh credentials or block Bun filesystem access. Verify the host-backed environment rather than repeating login; see WORKFLOW.md. Do not print credentials. Install failures are environment evidence, not proof of a code defect.

Generated next-env.d.ts may point to dev/build type output after running Next. Keep unintended generated-only changes out of commits.
