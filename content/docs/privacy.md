---
title: "Privacy & your data"
description: "What you can show, download or delete, and what stays if you delete your account."
group: "COMMUNITY"
order: 175
status: draft
---

Everything on this page is in **Settings**, under **Privacy and data**. LOADOUT hasn't opened to participants, so no real account has been deleted yet. The full privacy notice and retention periods are still being finalised, so this page covers what the controls do.

## Your name {#name}

Your name on LOADOUT starts as the one Hack Club Auth gives. You can change it in **Settings**, under **Account**. An encrypted copy of your Hack Club Auth name is kept apart from it, for the project record that Hack Club asks for. Your download includes it, and deleting your account removes it. This is a draft rule.

## Your mailing address {#address}

These are draft rules. Once the mailing address check is on, sign-in asks Hack Club Auth for your address. There's no address form on LOADOUT. For the ship check, your account keeps a yes or no: whether Hack Club Auth had a complete address when you last signed in. It also keeps an encrypted copy of the address, for the project record that Hack Club asks for.

The team can also send parcels to that address. Then an encrypted copy is held while you're signed in, and on an order until it's delivered or cancelled. It is not switched on yet.

## Your birth date {#birth-date}

This is a draft rule, and it is not switched on yet. When it is, sign-in asks Hack Club Auth for your birth date. It is stored encrypted, used to check your age when your work is reviewed, and put on the project record.

## Project records sent to Hack Club {#records}

This is a draft rule, and it is not switched on yet. When a project is finally approved, LOADOUT sends one record for each person on it to a table in Airtable that the program's organisers check, and they forward it to Hack Club's shared program database. Your record holds your legal name, email, birth date and address where LOADOUT has them, your newly approved hours, the project's links and description, its team's handles, the reviewer's notes on the approval and links to your tracked work.

Your download includes your legal name, birth date, address and when a record was sent. A download made with an [API key](/docs/api) leaves out the name, birth date and address. Deleting your account removes what LOADOUT holds and deletes your rows in that Airtable table. A record already forwarded to the shared database has to be removed there: ask the team.

## Journal photos {#journal-photos}

This is a draft rule. A photo you add to a journal entry may be stored on the Hack Club CDN, after its location and camera data are removed. It has its own web address, and anyone who has that address can open the photo without signing in. Taking a photo out of an entry, or deleting the entry, the project or your account, asks the CDN to delete the file.

## Public stats {#stats}

Your handle and your hours can appear on the [leaderboard](/docs/community#leaderboard) and in public stats, but only if you turn that on. It starts **off**. When it's on, people see your handle and your hours and nothing else. Turning it off takes effect straight away. The leaderboard counts synced tracker hours, not approved hours.

## Download your data {#export}

“Download my data” gives you everything LOADOUT holds about you in one JSON file. You can download it up to twice a day. The file leaves out reviewer notes, staff-only fields, and key or session secrets.

## Delete your account {#delete}

You can ask to delete your account at any time. Type your handle to confirm, or your email address if you haven't chosen a handle.

1. **A waiting period starts.** It lasts 14 days. Settings shows the date your account will be deleted. Until then nothing is removed, and you can cancel.
2. **Your API keys stop working straight away.** See [API keys](/docs/api).
3. **On that date, deletion runs.** A scheduled job carries it out, and the team switches that job on. Until it's on, a request waits and nothing is removed. Deleted data can't be brought back.

This is a draft rule: deleted data can stay for a while in database backups, where the copies taken before an update are limited to the newest 7, and each new one removes any older than 30 days.

### What is removed {#removed}

Your projects, journal entries and photos, comments, kudos, bookmarks, wishlist, follows and blocks, notifications, sessions, API keys, Toolbelt uses, event RSVPs, poll votes, referrals, collaborator links, and any linked tracker data such as synced Hackatime time.

If your approved hours were on a project someone else owns, those hours stop counting toward that project. Pending Ore you were due from that project is reversed.

### What is kept, without your name {#kept}

Some records have to stay so the program's books and safety records add up. Your name and links to you are removed from them, apart from what a ban needs:

- Your Ore ledger and your shop orders.
- Custom Orders, support tickets and reviewer payouts.
- Moderation records such as reports, bans and the audit log.
- A blank account record that can't sign in, so those records still make sense.

### If your account is banned {#banned}

Deleting a banned account removes the same things, but it doesn't remove the ban. To enforce it we keep a scrambled fingerprint of your Hack Club Auth ID, made with a secret key, with no name or email in it. We also keep the ban's dates and the reason staff wrote down. Signing in with the same Hack Club account is refused until the ban is lifted or runs out. After that you can sign in as a new account, and the fingerprint is deleted when you do.

A Hackatime connection isn't live yet. When it is, deleting your account will remove the tokens we hold for it.

## Questions {#questions}

Ask in [#loadout-help](https://app.slack.com/client/E09V59WQY1E/C0C6XBLM0M7). Don't post passwords, tokens or other private details there.
