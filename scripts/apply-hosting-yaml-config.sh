#!/usr/bin/env bash
# Copy top-level scalar keys from hosting.yaml into the selected Pulumi stack.
# Uses read-hosting-yaml.sh, the same parser as stack setup.
# YAML lists stay in the file. Account and zone are set by
# configure-product-pulumi-stack.sh from that parser.
set -euo pipefail

file="${1:-hosting.yaml}"
[[ -f "$file" ]] || exit 0

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
parsed="$(bash "${script_dir}/read-hosting-yaml.sh" "$file")"

while IFS=$'\t' read -r key val || [[ -n "${key:-}" ]]; do
  [[ -n "$key" ]] || continue
  case "$key" in
    accountId|zoneId) continue ;;
  esac
  pulumi config set "$key" "$val"
done <<< "$parsed"
