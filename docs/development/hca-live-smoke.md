# Hack Club Auth live sign-in smoke checklist

**Status:** Owner-run after the Hack Club Auth app is registered. No live HCA credentials or provider account were used for this implementation.

## Register the app

- [ ] Create or confirm the LOADOUT staging app in Hack Club Auth.
- [ ] Register the production callback URI exactly as `https://<site-host>/api/auth/hackclub/callback`. Do not add a trailing slash, query string, or wildcard.
- [ ] If local provider testing is needed, register `http://localhost:3010/api/auth/hackclub/callback` as a separate development URI. Never use it in production.
- [ ] Confirm the app uses the authorization-code flow and whether it supports PKCE with `S256`, accepts `code_verifier` at the token endpoint, and supports the OIDC `nonce` parameter.
- [ ] Approve the least scope set the app needs. The current default is `openid profile slack_id verification_status`; set `HCA_SCOPES` to the exact approved set, including `openid`.
- [ ] Shipping addresses for the fulfilment desk are opt-in. Only after HQ ticks the `address` scope on the HCA app page, set `LOADOUT_HCA_ADDRESS=on` (and `LOADOUT_PII_KEY`): the app then adds `address` to the requested scopes. With the variable on and the scope unticked, HCA refuses every sign-in, so turn the variable off again first if the scope is ever removed. With it off, fulfillers see "Address not available" and ask the buyer in Slack.
- [ ] Confirm the expected claims and their meaning with HCA. The current `/api/v1/me` reader requires `identity.id` and can read `primary_email`, `first_name`, `last_name`, `verification_status`, and `slack_id`. The app does not rely on an ID token today.
- [ ] If HCA returns an ID token, confirm its issuer, audience, signature keys, expiry, subject, and nonce behavior. This flow does not validate an ID token or its nonce claim; do not treat sending `nonce` as validation.
- [ ] Store the client secret only in the server's secret configuration. Never put its value in `.env.example`, a browser variable, a ticket, or a log.

## Configure and check the deployment

- [ ] Set `HCA_CLIENT_ID`, `HCA_CLIENT_SECRET`, `HCA_REDIRECT_URI`, `HCA_SCOPES`, `NEXT_PUBLIC_LOADOUT_SITE_URL`, and `DATABASE_URL` in the intended environment.
- [ ] Make sure `HCA_REDIRECT_URI` is HTTPS and its host matches `NEXT_PUBLIC_LOADOUT_SITE_URL` exactly.
- [ ] Leave `HCA_PKCE_ENABLED` unset or false until HCA confirms both PKCE S256 and nonce support. Turn it on only for a controlled smoke after that confirmation.
- [ ] Run `bun run scripts/check-hca.ts` from `apps/landing`. It prints configuration names and statuses, not configured values. It also reports whether `DATABASE_URL` is set, because sign-in stores its attempt and session in the database, and checks HCA discovery reachability.
- [ ] Confirm the checker fails when any required setting is missing, the redirect URI is not HTTPS or has the wrong host/path, or `HCA_SCOPES` omits `openid`.

## Use approved test accounts

- [ ] Use only owner-approved HCA test accounts. Do not use participant accounts or real minor data until the owner has approved that use.
- [ ] Have one account that can exercise first sign-in and one existing LOADOUT identity for repeat sign-in. Confirm which email and verification claims each account is expected to return.
- [ ] Do not change eligibility, age, or verification policy during this smoke. Record any mismatch for the owner to decide.

## Verify the browser flow

- [ ] With HCA credentials or database configuration absent, open `/dashboard/sign-in`. It should show **Not configured** and a disabled button. Starting the route must not redirect to HCA or fall back to localhost in production.
- [ ] With valid configuration, start sign-in and confirm HCA receives the exact configured callback URI and approved scopes.
- [ ] With `HCA_PKCE_ENABLED` enabled, confirm the authorization request uses `code_challenge_method=S256` and includes `nonce`. Confirm the token exchange uses the verifier from the short-lived HttpOnly cookie. Do not copy cookie or verifier values into notes.
- [ ] Confirm the nonce and verifier cookies are HttpOnly, SameSite=Lax, Secure in production, and expire with the ten-minute login attempt. The verifier cookie path should be only `/api/auth/hackclub/callback`.
- [ ] Deny provider consent and verify the page shows the fixed denial message.
- [ ] Try a missing, expired, replayed, and wrong-browser state/cookie. Each must fail without creating a session.
- [ ] Complete sign-in. Confirm the callback creates one session and returns to `/dashboard`.
- [ ] Check server logs and visible error URLs for the authorization code, client secret, access token, verifier, provider response body, and personal claim values. None should appear.
- [ ] Repeat sign-in for the existing identity and confirm it returns to the same LOADOUT person without creating a duplicate.

## Record the result

- [ ] Record the HCA app registration owner, approved callback host, scopes, claim meanings, PKCE/nonce support, test-account identifiers in the approved private system, and the date of the live smoke.
- [ ] Keep provider and privacy decisions open until the owner confirms the verification claim contract and whether an ID-token validation step is required before nonce can be treated as a security check.
