#!/usr/bin/env bash
# Copy top-level scalar keys from hosting.yaml into the selected Pulumi stack.
# YAML lists (pagesHostnames) stay in the file; the program reads them there.
# Account and zone are set earlier in configure-product-pulumi-stack.sh.
set -euo pipefail

file="${1:-hosting.yaml}"
[[ -f "$file" ]] || exit 0

while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
  # List items and other nested lines are not Pulumi config keys.
  [[ "$line" =~ ^[A-Za-z][A-Za-z0-9]*: ]] || continue
  key="${line%%:*}"
  val="${line#*:}"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  case "$key" in
    accountId|zoneId) continue ;;
  esac
  [[ -n "$val" && "$val" != YOUR_* ]] || continue
  pulumi config set "$key" "$val"
done < "$file"
