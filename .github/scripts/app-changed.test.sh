#!/usr/bin/env bash
# Tests app-changed.sh against a scratch repository: documentation-only changes skip the app checks, app
# changes run them, and a diff that cannot be read runs them too.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
check="${script_dir}/app-changed.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

git_quiet() {
  git -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false "$@" >/dev/null
}

repo="$tmp/repo"
git init -q "$repo"
mkdir -p "$repo/docs" "$repo/apps/landing"
printf 'one\n' > "$repo/docs/notes.md"
printf 'one\n' > "$repo/apps/landing/page.ts"
git -C "$repo" add .
git_quiet -C "$repo" commit -q -m base
base="$(git -C "$repo" rev-parse HEAD)"

expect_app() {
  local expected="$1" reason="$2" output="$tmp/output"
  : > "$output"
  (cd "$repo" && EVENT_NAME=pull_request PR_BASE_SHA="$base" GITHUB_OUTPUT="$output" bash "$check" >/dev/null)
  if [[ "$(cat "$output")" != "app=${expected}" ]]; then
    printf 'expected app=%s when %s, got: %s\n' "$expected" "$reason" "$(cat "$output")" >&2
    exit 1
  fi
}

printf 'two\n' > "$repo/docs/notes.md"
git -C "$repo" add .
git_quiet -C "$repo" commit -q -m docs
expect_app false "only documentation changed"

printf 'two\n' > "$repo/apps/landing/page.ts"
git -C "$repo" add .
git_quiet -C "$repo" commit -q -m app
expect_app true "an app file changed"

# HEAD now names a branch with no commits, so the diff fails while the base commit still exists.
git -C "$repo" symbolic-ref HEAD refs/heads/unborn
expect_app true "the changed files cannot be listed"

echo "app-changed: ok"
