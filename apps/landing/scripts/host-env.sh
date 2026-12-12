# shellcheck shell=bash
# Loads the host environment file into this shell the way the app reads it. Sourced by deploy-nest.sh and run-cron-job.sh.
# The file is dotenv-format text (KEY=value lines), never shell: print-host-env.mjs parses it with the app's own loader and this
# function only exports the names and values that come back. Values stay out of any output.
#
# Usage: load_host_env <app-dir> <env-file>
load_host_env() {
  local app_dir="$1" env_file="$2" out name value
  if ! command -v node >/dev/null 2>&1; then
    echo "node is not on PATH; cannot read $env_file"
    return 1
  fi
  out="$(mktemp)" || return 1
  if ! node "$app_dir/scripts/print-host-env.mjs" "$app_dir" "$env_file" > "$out"; then
    rm -f "$out"
    echo "Could not read $env_file as an environment file"
    return 1
  fi
  local status=0
  while IFS= read -r -d '' name && IFS= read -r -d '' value; do
    if ! export "$name=$value"; then
      echo "Could not set $name from $env_file"
      status=1
      break
    fi
  done < "$out"
  rm -f "$out"
  return "$status"
}
