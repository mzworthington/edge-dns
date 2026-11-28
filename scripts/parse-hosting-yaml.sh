#!/usr/bin/env bash
# Emit KEY=VALUE for each top-level scalar in hosting.yaml.
# YAML lists stay in the file. Placeholders that start with YOUR_ stay unset.
set -euo pipefail

file="${1:-hosting.yaml}"
[[ -f "$file" ]] || {
  echo "Missing $file" >&2
  exit 1
}

while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
  [[ "$line" =~ ^[A-Za-z][A-Za-z0-9]*: ]] || continue
  key="${line%%:*}"
  val="${line#*:}"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  [[ -n "$val" && "$val" != YOUR_* ]] || continue
  printf '%s=%s\n' "$key" "$val"
done < "$file"
