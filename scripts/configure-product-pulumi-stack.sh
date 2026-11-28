#!/usr/bin/env bash
# Configure the selected product Pulumi stack from one read of hosting.yaml.
# Called from setup-pulumi-cloudflare after the toolchain is installed.
# Account and zone are required. Other scalars come from that same read.
# The API token stays a secret.
set -euo pipefail

: "${STACK_NAME:?Set STACK_NAME}"
: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN}"

[[ -f hosting.yaml ]] || {
  echo "Missing hosting.yaml" >&2
  exit 1
}

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
parsed="$(bash "${script_dir}/read-hosting-yaml.sh" hosting.yaml)"

declare -A seen=()
keys=()
vals=()
account_id=""
zone_id=""
while IFS=$'\t' read -r key val || [[ -n "${key:-}" ]]; do
  [[ -n "$key" ]] || continue
  # First occurrence wins, so a repeated key cannot override account or zone.
  [[ -z "${seen[$key]+x}" ]] || continue
  seen["$key"]=1
  keys+=("$key")
  vals+=("$val")
  case "$key" in
    accountId) account_id="$val" ;;
    zoneId) zone_id="$val" ;;
  esac
done <<< "$parsed"

missing=0
if [[ -z "$account_id" ]]; then
  echo "missing-account: set accountId in hosting.yaml" >&2
  missing=1
fi
if [[ -z "$zone_id" ]]; then
  echo "missing-zone: set zoneId in hosting.yaml" >&2
  missing=1
fi
[[ "$missing" -eq 0 ]] || exit 1

pulumi stack select "$STACK_NAME" 2>/dev/null || pulumi stack init "$STACK_NAME"

# Pulumi.<stack>.yaml is gitignored, so a CI checkout has no local copy.
# config set would then write a partial file and preview would miss every key
# it did not just set (hostnames, apex domain, catalog). Rehydrate from the
# last deployment first. A brand-new stack has nothing to rehydrate.
refresh_log="$(mktemp)"
if ! pulumi config refresh --force >"$refresh_log" 2>&1; then
  if ! grep -q "no previous deployment" "$refresh_log"; then
    cat "$refresh_log" >&2
    rm -f "$refresh_log"
    exit 1
  fi
fi
rm -f "$refresh_log"

pulumi config set accountId "$account_id"
pulumi config set zoneId "$zone_id"
pulumi config set --secret cloudflare:apiToken "$CLOUDFLARE_API_TOKEN"

for i in "${!keys[@]}"; do
  case "${keys[$i]}" in
    accountId|zoneId) continue ;;
  esac
  pulumi config set "${keys[$i]}" "${vals[$i]}"
done

if [[ -n "${EXTRA_CONFIG:-}" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    key="${line%%=*}"
    val="${line#*=}"
    [[ -n "$key" && "$key" != "$line" ]] || {
      echo "Invalid extra-config line (expected KEY=VALUE): $line" >&2
      exit 1
    }
    pulumi config set "$key" "$val" --plaintext
  done <<< "$EXTRA_CONFIG"
fi
