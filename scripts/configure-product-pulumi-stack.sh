#!/usr/bin/env bash
# Configure the selected product Pulumi stack from hosting.yaml in the cwd.
# Called from setup-pulumi-cloudflare after the toolchain is installed.
# Account and zone are required. Other scalars are copied by
# apply-hosting-yaml-config.sh. The API token stays a secret.
set -euo pipefail

: "${STACK_NAME:?Set STACK_NAME}"
: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN}"

[[ -f hosting.yaml ]] || {
  echo "Missing hosting.yaml" >&2
  exit 1
}

read_hosting() {
  awk -F': *' -v key="$1" '$1 == key { print $2; exit }' hosting.yaml
}

account_id="$(read_hosting accountId)"
zone_id="$(read_hosting zoneId)"
if [[ -z "$account_id" || "$account_id" == YOUR_* ]]; then
  echo "Set accountId in hosting.yaml" >&2
  exit 1
fi
if [[ -z "$zone_id" || "$zone_id" == YOUR_* ]]; then
  echo "Set zoneId in hosting.yaml" >&2
  exit 1
fi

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

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bash "${script_dir}/apply-hosting-yaml-config.sh" hosting.yaml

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
