#!/usr/bin/env bash
# Exercises the same streamed entry point as the deployment workflow in a temporary tree.
set -euo pipefail

HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
sandbox="$(mktemp -d)"
watcher=""
cleanup() {
  if [ -n "$watcher" ]; then
    kill "$watcher" 2>/dev/null || true
    wait "$watcher" 2>/dev/null || true
  fi
  rm -rf -- "$sandbox"
}
trap cleanup EXIT
cd "$sandbox"
export PATH="$sandbox/bin:$PATH"
# Without this the script puts the host's own tool directories ahead of the stand-ins below.
export LOADOUT_TOOL_PATH=""
mkdir bin
export RELEASE_SHA=1111111111111111111111111111111111111111
old=2222222222222222222222222222222222222222
older=3333333333333333333333333333333333333333
spare=4444444444444444444444444444444444444444

make_command() {
  local name="$1"
  cat > "bin/$name"
  chmod +x "bin/$name"
}

make_command pg_dump <<'EOF'
#!/bin/bash
[ "$1" = --version ] && exit 0
[ "${FAIL_DUMP:-}" = 1 ] && exit 1
while [ $# -gt 0 ]; do
  [ "$1" = --file ] && printf dump > "$2"
  shift
done
EOF
make_command bun <<'EOF'
#!/bin/bash
exit 0
EOF
make_command pm2 <<'EOF'
#!/bin/bash
case "$1" in
  start) pwd -P > "$FIXTURE_PM2_CWD" ;;
  jlist)
    if [ -f "$FIXTURE_PM2_CWD" ]; then
      printf '[{"name":"loadout","pm2_env":{"status":"online","pm_cwd":"%s"}}]\n' "$(cat "$FIXTURE_PM2_CWD")"
    else
      echo '[]'
    fi
    ;;
  delete|save) exit 0 ;;
  *) exit 99 ;;
esac
EOF
make_command curl <<'EOF'
#!/bin/bash
if [[ "${*: -1}" == *:3001/api/health/ready && "${FAIL_PROMOTION:-}" == 1 ]]; then exit 22; fi
exit 0
EOF
make_command install <<'EOF'
#!/bin/bash
[[ "${*: -1}" == /etc/cron.d/loadout ]]
EOF
make_command sleep <<'EOF'
#!/bin/bash
exit 0
EOF

fixture() {
  export APP_ROOT="$sandbox/$1"
  export FIXTURE_PM2_CWD="$APP_ROOT/pm2-cwd"
  export RELEASE_ARCHIVE="$APP_ROOT/input.tgz"
  mkdir -p "$APP_ROOT/shared/uploads" "$APP_ROOT/releases/"{$RELEASE_SHA,$old,$older,$spare}
  touch "$APP_ROOT/shared/loadout.env" "$APP_ROOT/shared/uploads/photo" "$RELEASE_ARCHIVE"
  ln -s "$APP_ROOT/releases/$old" "$APP_ROOT/current"
  ln -s "$APP_ROOT/releases/$older" "$APP_ROOT/previous"
  ln -s "$APP_ROOT/shared/uploads" "$APP_ROOT/releases/5555555555555555555555555555555555555555"
  printf keep > "$APP_ROOT/releases/foreign"
  for sha in "$RELEASE_SHA" "$old" "$older" "$spare"; do
    mkdir -p "$APP_ROOT/releases/$sha/apps/landing/"{scripts,.next,node_modules/.bin,node_modules/next/dist/bin}
    touch "$APP_ROOT/releases/$sha/"{package.json,apps/landing/package.json}
    cp "$HERE/backup-database.mjs" "$HERE/release-warnings.mjs" "$HERE/container-env.mjs" "$APP_ROOT/releases/$sha/apps/landing/scripts/"
    cat > "$APP_ROOT/releases/$sha/apps/landing/node_modules/.bin/prisma" <<'EOF'
#!/bin/bash
touch "$APP_ROOT/migrated"
EOF
    chmod +x "$APP_ROOT/releases/$sha/apps/landing/node_modules/.bin/prisma"
    printf 'setInterval(() => {}, 60000);\n' > "$APP_ROOT/releases/$sha/apps/landing/node_modules/next/dist/bin/next"
    cat > "$APP_ROOT/releases/$sha/apps/landing/scripts/host-env.sh" <<'EOF'
load_host_env() {
  export DATABASE_URL=postgresql://fixture:fixture@127.0.0.1:1/fixture HCA_CLIENT_ID=fixture HCA_CLIENT_SECRET=fixture HCA_REDIRECT_URI=fixture
  export CRON_SECRET=fixture LOADOUT_REVIEW_HOST=fixture NEXT_PUBLIC_LOADOUT_SITE_URL=fixture LOADOUT_TRUST_PROXY=true
  export LOADOUT_BAN_HASH_KEY=fixture-ban-hash-key-0123456789abcdef
}
EOF
  done
}

assert_path() {
  if ! test "$@"; then printf 'assertion failed: %s\n' "$*"; exit 1; fi
}

fixture success
bash -s < "$HERE/deploy-nest.sh"
assert_path -d "$APP_ROOT/releases/$RELEASE_SHA"
assert_path -d "$APP_ROOT/releases/$old"
assert_path ! -e "$APP_ROOT/releases/$older"
assert_path ! -e "$APP_ROOT/releases/$spare"
assert_path -L "$APP_ROOT/releases/5555555555555555555555555555555555555555"
assert_path -f "$APP_ROOT/releases/foreign"
assert_path -f "$APP_ROOT/shared/uploads/photo"
assert_path -f "$RELEASE_ARCHIVE"
echo 'Verified successful release prunes old deploy directories only'
assert_path -f "$APP_ROOT/migrated"
dumps=("$APP_ROOT/shared/backups/"loadout-*.dump)
assert_path -s "${dumps[0]}"
assert_path "$(stat -c %a "${dumps[0]}")" = 600
assert_path "$(stat -c %a "$APP_ROOT/shared/backups")" = 700
echo 'Verified the database was backed up, owner-only'

fixture failed-backup
if FAIL_DUMP=1 bash -s < "$HERE/deploy-nest.sh"; then
  echo 'expected a failed backup to stop the deploy'; exit 1
fi
assert_path ! -e "$APP_ROOT/migrated"
assert_path "$(readlink "$APP_ROOT/current")" = "$APP_ROOT/releases/$old"
assert_path -z "$(ls -A "$APP_ROOT/shared/backups")"
echo 'Verified a failed backup stops the deploy before migrating'

fixture failed-promotion
if FAIL_PROMOTION=1 bash -s < "$HERE/deploy-nest.sh"; then
  echo 'expected promotion to fail'; exit 1
fi
assert_path -d "$APP_ROOT/releases/$older"
assert_path -d "$APP_ROOT/releases/$spare"
assert_path -f "$RELEASE_ARCHIVE"
assert_path "$(readlink "$APP_ROOT/current")" = "$APP_ROOT/releases/$old"
echo 'Verified failed promotion rolls back without pruning'

fixture concurrent
(
  flock -n 8
  if bash -s < "$HERE/deploy-nest.sh" 8>&-; then
    echo 'expected a concurrent release to be refused'; exit 1
  fi
) 8>>"$APP_ROOT/.deploy.lock"
assert_path "$(readlink "$APP_ROOT/current")" = "$APP_ROOT/releases/$old"
assert_path -d "$APP_ROOT/releases/$older"
echo 'Verified a concurrent deployment cannot promote or prune'

fixture unsafe-rollback
mv "$APP_ROOT/current" "$APP_ROOT/saved-current"
ln -s "$APP_ROOT/shared/uploads" "$APP_ROOT/current"
bash -s < "$HERE/deploy-nest.sh"
assert_path -d "$APP_ROOT/releases/$older"
assert_path -d "$APP_ROOT/releases/$spare"
assert_path -f "$APP_ROOT/shared/uploads/photo"
echo 'Verified an unsafe rollback pointer prevents pruning'

fixture retry
ln -sfn "$APP_ROOT/releases/$RELEASE_SHA" "$APP_ROOT/current"
ln -sfn "$APP_ROOT/releases/$old" "$APP_ROOT/previous"
bash -s < "$HERE/deploy-nest.sh"
assert_path -d "$APP_ROOT/releases/$old"
assert_path ! -e "$APP_ROOT/releases/$older"
assert_path "$(readlink "$APP_ROOT/previous")" = "$APP_ROOT/releases/$old"
echo 'Verified retrying the current SHA preserves its previous rollback'

fixture in-use
(
  cd "$APP_ROOT/releases/$older"
  touch "$APP_ROOT/watcher-ready"
  exec /bin/sleep 120
) &
watcher=$!
for _ in {1..20}; do
  [ -f "$APP_ROOT/watcher-ready" ] && break
  /bin/sleep 0.05
done
assert_path -f "$APP_ROOT/watcher-ready"
bash -s < "$HERE/deploy-nest.sh"
assert_path -d "$APP_ROOT/releases/$older"
assert_path ! -e "$APP_ROOT/releases/$spare"
kill "$watcher"
wait "$watcher" 2>/dev/null || true
watcher=""
echo 'Verified a release with a running process is not pruned'

fixture custom-uploads
mkdir -p "$APP_ROOT/releases/$older/uploads"
touch "$APP_ROOT/releases/$older/uploads/photo"
LOADOUT_UPLOAD_DIR="$APP_ROOT/releases/$older/uploads" bash -s < "$HERE/deploy-nest.sh"
assert_path -f "$APP_ROOT/releases/$older/uploads/photo"
assert_path ! -e "$APP_ROOT/releases/$spare"
echo 'Verified explicitly configured uploads stay intact even inside a historical release'
