#!/usr/bin/env bash
# Copy top-level scalar keys from hosting.yaml into the selected Pulumi stack.
# YAML lists (pagesHostnames) stay in the file; the program reads them there.
# Account and zone are set earlier in configure-product-pulumi-stack.sh.
set -euo pipefail

file="${1:-hosting.yaml}"
[[ -f "$file" ]] || exit 0

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
while IFS= read -r kv || [[ -n "$kv" ]]; do
  key="${kv%%=*}"
  val="${kv#*=}"
  case "$key" in
    accountId|zoneId) continue ;;
  esac
  pulumi config set "$key" "$val"
done < <(bash "${script_dir}/parse-hosting-yaml.sh" "$file")
