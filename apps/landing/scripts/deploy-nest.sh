#!/usr/bin/env bash
set -euo pipefail

# Pin PM2 and Bun to the invoking user's environment. A non-interactive SSH
# shell does not read the login profile, so these paths are set explicitly.
export PM2_HOME="${PM2_HOME:-$HOME/.pm2}"
export PATH="/root/.bun/bin:/opt/node24/bin:$PATH"

# Verified before anything changes: the PM2 state check and the health check need these, and a missing one must not
# look like a failed release.
for tool in node pm2 curl bun; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "$tool is not on PATH ($PATH); the deploy cannot verify the release"
    exit 2
  fi
done

if [ -z "${RELEASE_SHA:-}" ] || [ -z "${RELEASE_ARCHIVE:-}" ] || [ -z "${APP_ROOT:-}" ]; then
  echo "RELEASE_SHA, RELEASE_ARCHIVE and APP_ROOT are required"
  exit 2
fi

case "$RELEASE_SHA" in
  *[!a-fA-F0-9]*|'') echo "RELEASE_SHA must be a hexadecimal commit"; exit 2 ;;
esac

if [ ! -f "$RELEASE_ARCHIVE" ]; then
  echo "Release archive not found"
  exit 2
fi

RELEASE_DIR="$APP_ROOT/releases/$RELEASE_SHA"
APP_DIR="$RELEASE_DIR/apps/landing"
CURRENT_LINK="$APP_ROOT/current"
PREVIOUS_LINK="$APP_ROOT/previous"
SHARED_ENV="$APP_ROOT/shared/loadout.env"
HEALTH_URL="http://127.0.0.1:3001/"
READY_URL="http://127.0.0.1:3001/api/health/ready"
PREFLIGHT_PORT=3002
PREFLIGHT_URL="http://127.0.0.1:$PREFLIGHT_PORT/api/health/ready"

if [ ! -f "$SHARED_ENV" ]; then
  echo "Missing $SHARED_ENV; the server env file must exist before deploying"
  exit 2
fi

mkdir -p "$APP_ROOT/releases"

if [ ! -f "$RELEASE_DIR/package.json" ]; then
  mkdir -p "$RELEASE_DIR"
  tar -xzf "$RELEASE_ARCHIVE" -C "$RELEASE_DIR"
fi

if [ ! -f "$RELEASE_DIR/package.json" ] || [ ! -f "$APP_DIR/package.json" ] || [ ! -d "$APP_DIR/.next" ]; then
  echo "Release archive is missing the app contract"
  exit 2
fi

# Re-check the extracted archive before touching the database or release pointers.
bun run "$APP_DIR/scripts/check-nest-artifact.ts" "$RELEASE_DIR"

# The environment lives outside the release so it survives every deploy.
ln -sfn "$SHARED_ENV" "$APP_DIR/.env.local"

# This file is created on the host from the operator's secret environment and is not in the repository. It is read the way the
# app reads it, as dotenv text, never run as shell (see host-env.sh).
# shellcheck source=/dev/null
. "$APP_DIR/scripts/host-env.sh"
load_host_env "$APP_DIR" "$SHARED_ENV" || exit 2

# Required deployment settings are checked by name only; their values stay out of deployment output.
require_release_config() {
  local name
  for name in DATABASE_URL HCA_CLIENT_ID HCA_CLIENT_SECRET HCA_REDIRECT_URI CRON_SECRET LOADOUT_REVIEW_HOST NEXT_PUBLIC_LOADOUT_SITE_URL; do
    if [ -z "${!name:-}" ]; then
      echo "$name is not set in the host environment"
      return 1
    fi
  done
  # Without the proxy flag every /api/v1 caller shares one rate-limit bucket (see lib/platform/client-ip.ts).
  if [ "${LOADOUT_TRUST_PROXY:-}" != "true" ]; then
    echo "LOADOUT_TRUST_PROXY must be \"true\" in the host environment"
    return 1
  fi
}
require_release_config

# The precheck is opt-in on Nest. Robert and Fraudy remain disabled unless their own service settings are supplied.
export LOADOUT_PRECHECK="${LOADOUT_PRECHECK:-off}"

# Uploads live outside every release directory so a new deploy never hides existing journal photos and covers.
export LOADOUT_UPLOAD_DIR="${LOADOUT_UPLOAD_DIR:-$APP_ROOT/shared/uploads}"
mkdir -p "$LOADOUT_UPLOAD_DIR"

# The physical path of a release, as PM2 records it. The `current` link is re-pointed on every deploy.
release_path() {
  (cd "$1/apps/landing" && pwd -P)
}

# Print the working directory of the single online `loadout` process. Empty when none is online. A parse failure is an error.
running_cwd() {
  pm2 jlist 2>/dev/null | node -e '
    let s = "";
    process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const apps = JSON.parse(s).filter((p) => p.name === "loadout" && p.pm2_env.status === "online");
      if (apps.length > 1) { console.error("more than one online loadout process"); process.exit(3); }
      process.stdout.write(apps.length ? apps[0].pm2_env.pm_cwd : "");
    });
  '
}

# PM2 keeps the working directory it was started in, and `pm2 reload` keeps it too. Because `current` moves on every deploy,
# a reload could keep serving the previous release while the health check still passed. So every start deletes the old
# process and starts it from the release directory, then waits until PM2 runs from exactly that directory and the app answers.
start_and_verify() {
  local dir="$1" url="$2" attempt got=""
  pm2 delete loadout >/dev/null 2>&1 || true
  (cd "$dir" && pm2 start ecosystem.config.cjs --update-env)
  for ((attempt = 1; attempt <= 30; attempt++)); do
    got="$(running_cwd)" || got=""
    if [ "$got" = "$dir" ] && curl --fail --silent --show-error --max-time 5 "$url" >/dev/null; then
      pm2 save || return 1
      return 0
    fi
    sleep 1
  done
  echo "Expected PM2 to run from $dir, it runs from '${got:-nothing}', or the health check failed"
  return 1
}

# Use the Prisma CLI pinned in the candidate release. A failed migration stops the deploy before promotion or PM2 changes.
(
  cd "$APP_DIR"
  ./node_modules/.bin/prisma migrate deploy
)

# Start the candidate on loopback only. Readiness checks database access, applied migrations, auth names, and Docs before promotion.
PREFLIGHT_PID=""
stop_preflight() {
  if [ -n "$PREFLIGHT_PID" ]; then
    kill "$PREFLIGHT_PID" >/dev/null 2>&1 || true
    wait "$PREFLIGHT_PID" 2>/dev/null || true
    PREFLIGHT_PID=""
  fi
}
trap stop_preflight EXIT

preflight_candidate() {
  local dir="$1" attempt
  (
    cd "$dir"
    exec env NODE_ENV=production PORT="$PREFLIGHT_PORT" node ./node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$PREFLIGHT_PORT"
  ) >/dev/null 2>&1 &
  PREFLIGHT_PID=$!
  for attempt in $(seq 1 30); do
    if ! kill -0 "$PREFLIGHT_PID" >/dev/null 2>&1; then break; fi
    if curl --fail --silent --show-error --max-time 5 "$PREFLIGHT_URL" >/dev/null 2>&1; then
      stop_preflight
      return 0
    fi
    sleep 1
  done
  stop_preflight
  echo "Candidate readiness failed; the current release and PM2 process remain unchanged"
  return 1
}

NEW_DIR="$(release_path "$RELEASE_DIR")"
if ! preflight_candidate "$NEW_DIR"; then
  exit 1
fi

# The scheduled platform jobs (lib/platform/jobs/registry.ts). Nothing else runs them, so the deploy owns the schedule. Each line
# calls the app's authenticated cron endpoint on this host through scripts/run-cron-job.sh. The file is rewritten on every deploy.
install_cron() {
  local cron_file="/etc/cron.d/loadout" tmp node_dir
  if [ -z "${CRON_SECRET:-}" ]; then
    echo "CRON_SECRET is required to install the authenticated scheduler"
    return 1
  fi
  # The cron runner reads the host file with this node, so cron's PATH must reach the same one the deploy uses.
  node_dir="$(dirname "$(command -v node)")"
  tmp="$(mktemp)"
  cat > "$tmp" <<EOF
SHELL=/bin/bash
PATH=$node_dir:/usr/local/bin:/usr/bin:/bin
# Written by apps/landing/scripts/deploy-nest.sh on every deploy. Edit the deploy script, not this file.
*/10 * * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh queue-health $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
17 * * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh session-cleanup $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
23 * * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh rate-limit-cleanup $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
5 */12 * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh stats-snapshot $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
15 3 * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh hackatime-sync $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
30 4 * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh airbridge-preview $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
10,40 * * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh fraud-precheck $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
25,55 * * * * root bash $CURRENT_LINK/apps/landing/scripts/run-cron-job.sh fraud-robert-sync $SHARED_ENV >>/var/log/loadout-cron.log 2>&1
EOF
  if ! install -m 644 "$tmp" "$cron_file"; then
    rm -f "$tmp"
    echo "Could not install $cron_file"
    return 1
  fi
  rm -f "$tmp"
  echo "Installed $cron_file"
}

rollback_release() {
  local previous_dir
  if [ ! -L "$PREVIOUS_LINK" ]; then
    echo "No previous release to roll back to"
    return 1
  fi
  if ! ln -sfn "$(readlink "$PREVIOUS_LINK")" "$CURRENT_LINK"; then
    echo "Could not restore the previous release pointer"
    return 1
  fi
  previous_dir="$(release_path "$CURRENT_LINK")"
  if start_and_verify "$previous_dir" "$HEALTH_URL"; then
    echo "Rolled back to $previous_dir; binary rollback does not reverse database migrations"
    return 0
  fi
  echo "Rollback to $previous_dir also failed verification; the app needs attention"
  return 1
}

if [ -L "$CURRENT_LINK" ]; then
  ln -sfn "$(readlink "$CURRENT_LINK")" "$PREVIOUS_LINK"
fi
ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"

if start_and_verify "$NEW_DIR" "$READY_URL"; then
  if ! install_cron; then
    echo "Scheduler install failed; restoring the previous release"
    rollback_release || true
    exit 1
  fi
  echo "Deployed $RELEASE_SHA from $NEW_DIR"
  exit 0
fi

echo "New release $RELEASE_SHA failed verification; rolling back"
rollback_release || true
exit 1
