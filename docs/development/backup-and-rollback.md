# Backup and rollback runbook

This runbook is a template for an operator. Fill the host and recovery details before using Nest for a real release. No host or database restore was performed for this change.

## Operator-owned recovery details

| Item | Operator entry |
| --- | --- |
| Application host and owner | `[fill in]` |
| Release root | `/srv/loadout` or `[approved path]` |
| PostgreSQL provider, database, and owner | `[fill in]` |
| Backup/PITR procedure and encrypted backup location | `[fill in]` |
| Recovery point objective (RPO) | `[owner sets]` |
| Recovery time objective (RTO) | `[owner sets]` |
| Upload/media storage and restore procedure | `[fill in]` |
| Key and secret recovery location, including `LOADOUT_PII_KEY` if used | `[fill in]` |
| Incident contact and release operator | `[fill in]` |

## Before each release

- Confirm the candidate migration is compatible with the currently running binary. Use expand/contract changes when old and new binaries may run against the same schema.
- Confirm the latest encrypted database backup and point-in-time recovery window, plus durable uploads/media and required encryption keys. A database-only backup does not restore uploaded files or keys.
- Record the current `current` target, candidate release SHA, backup identifier, and operator. Check that the release inventory, configuration preflight, migration command, and readiness probe can run.
- Agree on the forward-repair or controlled-restore path for any migration that cannot safely coexist with the previous binary.

## What deployment rollback changes

The deploy script runs configuration checks and `prisma migrate deploy` before moving release pointers or changing PM2. A configuration or migration failure leaves `current`, `previous`, and the running PM2 process untouched. Candidate readiness also runs before promotion on loopback port 3002.

If the promoted process fails readiness, the script restores the previous binary pointer and starts that release. **This binary rollback does not reverse database schema changes or data writes.** The previous binary is usable only when the applied migrations remain backward compatible. The script does not create database backups or restore a database automatically.

When a migration or data change makes the prior binary incompatible, stop automated retries and coordinate a forward repair or controlled database restore with the database owner. A restore may lose writes made after the backup and must account for uploads and encryption keys. Never treat a successful pointer rollback as proof that the database was rolled back.

## Restore rehearsal checklist

Run the rehearsal against an isolated, non-production target with synthetic data. Do not overwrite the live database or shared uploads.

- [ ] Host, database provider, restore target, and rehearsal operator are recorded above.
- [ ] Capture an encrypted database backup and record its identifier, timestamp, and recovery point.
- [ ] Restore the backup to the isolated database using the documented provider procedure.
- [ ] Restore representative uploads/media and the matching encryption keys into isolated storage.
- [ ] Point an isolated release at the restored database and storage; keep it private from public ingress.
- [ ] Run the release readiness endpoint and confirm database, migration, auth-name, and Docs checks.
- [ ] Run the agreed synthetic smoke checks for sign-in configuration, participant data reads, reviewer routing, and selected scheduled jobs.
- [ ] Measure elapsed recovery time and data loss against the owner-approved RTO and RPO.
- [ ] Record the commands/procedure, start and finish times, result, gaps, and follow-up owner without recording secret values.
- [ ] Fix gaps and repeat the rehearsal until the database owner and release operator accept the result.

## Rehearsal record

| Field | Operator entry |
| --- | --- |
| Date and operator | `[fill in]` |
| Backup identifier and recovery point | `[fill in]` |
| Isolated restore target | `[fill in]` |
| Elapsed restore time / measured data loss | `[fill in]` |
| Readiness and smoke-check result | `[fill in]` |
| Gaps and follow-up owner | `[fill in]` |
| Database owner acceptance | `[fill in]` |
