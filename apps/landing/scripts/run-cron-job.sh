#!/usr/bin/env bash
# Runs one platform job through the app's own cron endpoint on this host. Called by /etc/cron.d/loadout, which the deploy
# script writes (scripts/deploy-nest.sh). The endpoint checks CRON_SECRET, so the bearer comes from the shared env file.
#
# Usage: run-cron-job.sh <job-name> <shared-env-file>
set -euo pipefail

job="${1:?job name is required}"
env_file="${2:?shared env file is required}"

case "$job" in
  hackatime-sync|stats-snapshot|queue-health|rate-limit-cleanup|session-cleanup|sponsor-cleanup|fraud-precheck|fraud-robert-sync|review-assignments|auto-tidy|erasure|airbridge-sync) ;;
  *) echo "unknown job: $job"; exit 2 ;;
esac

# This file is created on the host from the operator's secret environment and is not in the repository. It is read as data, not
# sourced: see host-env.sh.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
. "$here/host-env.sh"
load_host_env "$(dirname "$here")" "$env_file" || exit 2

if [ -z "${CRON_SECRET:-}" ]; then
  echo "CRON_SECRET is not set in $env_file; the cron endpoint refuses every request"
  exit 2
fi

# Still call disabled jobs so their authenticated route records a JobRun row. Missing service configuration stays a successful skip.
if [ "$job" = "fraud-precheck" ]; then
  # As the app reads it (lib/platform/fraud/config.ts): on unless "off". The job's own answer, logged below, has the final word.
  precheck="${LOADOUT_PRECHECK:-}"
  precheck="${precheck//[[:space:]]/}"
  if [ "${precheck,,}" = "off" ]; then echo "fraud-precheck precheck: skipped: not configured"; fi
  if [ -z "${LOADOUT_FRAUDY_KEY:-}" ]; then echo "fraud-precheck fraudy: skipped: not configured"; fi
fi
if [ "$job" = "fraud-robert-sync" ] && { [ -z "${LOADOUT_TELESCREEN_URL:-}" ] || [ -z "${LOADOUT_TELESCREEN_KEY:-}" ]; }; then
  echo "fraud-robert-sync: skipped: not configured"
fi

# --fail makes a 409 (the job is still running) or a 500 show up in the cron log.
exec curl --fail --silent --show-error --max-time 290 -X POST \
  -H "Authorization: Bearer $CRON_SECRET" \
  "http://127.0.0.1:3001/api/cron/$job"
