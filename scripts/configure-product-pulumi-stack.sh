#!/usr/bin/env bash
# Configure the selected product Pulumi stack from hosting.yaml in the cwd.
# Called from setup-pulumi-cloudflare after the toolchain is installed.
# Account and zone are required. Other scalars come from the same parse.
# The API token stays a secret.
set -euo pipefail

: "${STACK_NAME:?Set STACK_NAME}"
: "${CLOUDFLARE_API_TOKEN:?Set CLOUDFLARE_API_TOKEN}"

[[ -f hosting.yaml ]] || {
  echo "Missing hosting.yaml" >&2
  exit 1
}

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
parsed="$(mktemp)"
trap 'rm -f "$parsed"' EXIT
bash "${script_dir}/parse-hosting-yaml.sh" hosting.yaml > "$parsed"

account_id=""
zone_id=""
while IFS= read -r kv || [[ -n "$kv" ]]; do
  key="${kv%%=*}"
  val="${kv#*=}"
  case "$key" in
    accountId) account_id="$val" ;;
    zoneId) zone_id="$val" ;;
  esac
done < "$parsed"

if [[ -z "$account_id" ]]; then
  echo "Set accountId in hosting.yaml" >&2
  exit 1
fi
if [[ -z "$zone_id" ]]; then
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

while IFS= read -r kv || [[ -n "$kv" ]]; do
  key="${kv%%=*}"
  val="${kv#*=}"
  pulumi config set "$key" "$val"
done < "$parsed"
pulumi config set --secret cloudflare:apiToken "$CLOUDFLARE_API_TOKEN"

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
