#!/usr/bin/env bash
set -euo pipefail

manifest="docs/source-audit/reference-pins.tsv"
if [[ ! -f "$manifest" ]]; then
  echo "Missing reference pin manifest: $manifest" >&2
  exit 1
fi

declare -A manifest_names=()
while IFS=$'\t' read -r name url expected_sha extra || [[ -n "${name:-}${url:-}${expected_sha:-}${extra:-}" ]]; do
  [[ -z "${name:-}" || "$name" == \#* ]] && continue

  if [[ -n "${extra:-}" || -z "${url:-}" || -z "${expected_sha:-}" ]]; then
    printf 'Malformed reference pin row for %s\n' "$name" >&2
    exit 1
  fi
  if [[ ! "$name" =~ ^[a-z0-9-]+$ || ! "$expected_sha" =~ ^[0-9a-f]{40}$ ]]; then
    printf 'Invalid reference name or commit SHA in manifest: %s\n' "$name" >&2
    exit 1
  fi
  if [[ -n "${manifest_names[$name]+present}" ]]; then
    printf 'Duplicate reference pin in manifest: %s\n' "$name" >&2
    exit 1
  fi
  manifest_names[$name]=1

  actual_url="$(git config -f .gitmodules --get "submodule.references/${name}.url" || true)"
  if [[ -z "$actual_url" || "$actual_url" != "$url" ]]; then
    printf 'Unexpected URL for reference %s: expected %s, found %s\n' "$name" "$url" "$actual_url" >&2
    exit 1
  fi

  entry="$(git ls-tree HEAD -- "references/${name}")"
  expected_entry="$(printf '160000 commit %s\treferences/%s' "$expected_sha" "$name")"
  if [[ "$entry" != "$expected_entry" ]]; then
    printf 'Unexpected submodule pin for %s: expected %s, found %s\n' "$name" "$expected_entry" "$entry" >&2
    exit 1
  fi
done < "$manifest"

if [[ "${#manifest_names[@]}" -eq 0 ]]; then
  echo "Reference pin manifest contains no entries." >&2
  exit 1
fi

# Every submodule whose name or path sits under references/ must be in the manifest at the expected path.
# Keys look like submodule.references/pixl.path.
submodule_paths="$(git config -f .gitmodules --get-regexp '^submodule\..*\.path$' || true)"
reference_count=0
while read -r key path; do
  [[ -z "${key:-}" ]] && continue
  name="${key#submodule.}"
  name="${name%.path}"
  [[ "$name" != references/* && "$path" != references/* ]] && continue
  reference_count=$((reference_count + 1))
  if [[ "$name" != "$path" || -z "${manifest_names[${name#references/}]+present}" ]]; then
    printf 'Reference submodule is missing from the manifest or has an unexpected path: %s %s\n' "$key" "$path" >&2
    exit 1
  fi
done <<< "$submodule_paths"

if [[ "$reference_count" -ne "${#manifest_names[@]}" ]]; then
  printf 'Expected %s reference submodules in .gitmodules, found %s.\n' "${#manifest_names[@]}" "$reference_count" >&2
  exit 1
fi

# A gitlink committed under references/ without a .gitmodules entry would skip the checks above.
committed_entries="$(git ls-tree -r HEAD -- references/)"
while IFS=$'\t' read -r meta path; do
  [[ "${meta:-}" == "160000 commit "* ]] || continue
  if [[ -z "${manifest_names[${path#references/}]+present}" ]]; then
    printf 'Committed submodule is missing from the reference pin manifest: %s\n' "$path" >&2
    exit 1
  fi
done <<< "$committed_entries"

echo "Validated ${#manifest_names[@]} reference pins against .gitmodules and the committed tree."
