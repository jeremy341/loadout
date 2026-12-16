---
title: "API keys & the API"
description: "Make a read-only key to pull your own hours, projects and stats into your own tools."
group: "BUILD & REVIEW"
order: 95
status: draft
---

Want your hours on a dashboard of your own, or a script that checks your Ore? LOADOUT has a **read-only API**. You make a key, pick what it can read, and send requests with it. A key can only read. It can never change anything.

## Make a key {#key}

In **Settings**, open the **API** tab and create a key.

- **Name.** Up to 60 characters, such as “Laptop script”.
- **Permissions.** Pick one or more: profile, projects, journal, hours, ledger, activity, export and stats. A key can only see what you tick.
- **Expiry.** Optional. If you set one, it can be at most two years away.

You can have up to **5 active keys**. A key starts with `ldk_` and is shown **once**, when you make it, so copy it somewhere safe straight away. LOADOUT keeps only a scrambled version, so a lost key can't be shown again. Revoke it and make a new one.

## Use a key {#use}

Send the key in an `Authorization: Bearer ldk_...` header. Lists come back newest first, with a default size and a maximum you can see in the reference.

You can read your own profile, projects, hours, ledger, activity, track progress and a full export, plus public builder pages, project pages, stats and the leaderboard. Which of those your key can read depends on its permissions.

## Limits {#limits}

Each key gets **60 requests a minute and 5,000 a day**. Every caller's IP address also gets **20 requests a minute**, including calls made with a key. Data exports are limited to **two a day**, and the Settings download uses the same allowance. When you go over a limit, the API answers with a 429 and a `Retry-After` header that says how long to wait.

## Keep your key safe {#safety}

Treat a key like a password. Don't put it in your public repository, a screenshot or a journal entry. If it leaks, revoke it in Settings. Keys stop working if your account is banned or you schedule account deletion; see [Privacy & your data](/docs/privacy).

## Reference {#reference}

The full list of routes, fields and errors is the API reference at `/api/v1/docs`. You don't need a key to read it. The same description is available as an OpenAPI file at `/api/v1/openapi.yaml`.
