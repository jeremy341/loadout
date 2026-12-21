#!/usr/bin/env bash
# Tests check-reference-pins.sh: it must pass on this repository and on a scratch copy of its pins, and fail
# when a submodule under references/ is not in the manifest.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "${script_dir}/../.." && pwd)"
check="${script_dir}/check-reference-pins.sh"
manifest="docs/source-audit/reference-pins.tsv"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

(cd "$repo_root" && bash "$check")

git_quiet() {
  git -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false "$@" >/dev/null
}

# Builds a scratch repository with the real manifest, .gitmodules and pinned gitlinks.
make_repo() {
  local dir="$1" name sha
  git init -q "$dir"
  mkdir -p "$dir/docs/source-audit"
  cp "$repo_root/$manifest" "$dir/$manifest"
  cp "$repo_root/.gitmodules" "$dir/.gitmodules"
  while IFS=$'\t' read -r name _ sha; do
    [[ -z "$name" || "$name" == \#* ]] && continue
    git -C "$dir" update-index --add --cacheinfo "160000,${sha},references/${name}"
  done < "$repo_root/$manifest"
  git -C "$dir" add .gitmodules "$manifest"
  git_quiet -C "$dir" commit -q -m base
}

expect_failure() {
  local dir="$1" reason="$2"
  if (cd "$dir" && bash "$check" 2>/dev/null); then
    echo "expected the check to fail when ${reason}" >&2
    exit 1
  fi
}

extra_sha="0123456789abcdef0123456789abcdef01234567"

make_repo "$tmp/clean"
(cd "$tmp/clean" && bash "$check" >/dev/null)

make_repo "$tmp/extra-submodule"
git -C "$tmp/extra-submodule" config -f .gitmodules submodule.references/unaudited.path references/unaudited
git -C "$tmp/extra-submodule" config -f .gitmodules submodule.references/unaudited.url https://example.invalid/unaudited.git
git -C "$tmp/extra-submodule" update-index --add --cacheinfo "160000,${extra_sha},references/unaudited"
git -C "$tmp/extra-submodule" add .gitmodules
git_quiet -C "$tmp/extra-submodule" commit -q -m extra
expect_failure "$tmp/extra-submodule" "an unaudited submodule is added under references/"

make_repo "$tmp/renamed-submodule"
git -C "$tmp/renamed-submodule" config -f .gitmodules submodule.vendor.path references/vendor
git -C "$tmp/renamed-submodule" config -f .gitmodules submodule.vendor.url https://example.invalid/vendor.git
git -C "$tmp/renamed-submodule" add .gitmodules
git_quiet -C "$tmp/renamed-submodule" commit -q -m vendor
expect_failure "$tmp/renamed-submodule" "a submodule with another name points under references/"

make_repo "$tmp/bare-gitlink"
git -C "$tmp/bare-gitlink" update-index --add --cacheinfo "160000,${extra_sha},references/unlisted"
git_quiet -C "$tmp/bare-gitlink" commit -q -m gitlink
expect_failure "$tmp/bare-gitlink" "a gitlink under references/ has no .gitmodules entry"

make_repo "$tmp/no-paths"
git -C "$tmp/no-paths" config -f .gitmodules --unset-all submodule.references/pixl.path
git -C "$tmp/no-paths" config -f .gitmodules --unset-all submodule.references/ysws-template.path
git -C "$tmp/no-paths" config -f .gitmodules --unset-all submodule.references/stardance.path
git -C "$tmp/no-paths" config -f .gitmodules --unset-all submodule.references/stasis.path
git -C "$tmp/no-paths" add .gitmodules
git_quiet -C "$tmp/no-paths" commit -q -m no-paths
expect_failure "$tmp/no-paths" ".gitmodules gives no paths for the reference submodules"

echo "check-reference-pins: ok"
