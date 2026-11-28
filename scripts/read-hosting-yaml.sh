#!/usr/bin/env bash
# Print top-level scalar keys from hosting.yaml, one per line: key<TAB>value.
# This is the only reader of that file on the Pulumi setup path.
# Lists, comments, blanks, and values that still start with YOUR_ are omitted.
set -euo pipefail

file="${1:-hosting.yaml}"
[[ -f "$file" ]] || {
  echo "Missing ${file}" >&2
  exit 1
}

while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
  # List items and other nested lines are not Pulumi config keys.
  [[ "$line" =~ ^[A-Za-z][A-Za-z0-9]*: ]] || continue
  key="${line%%:*}"
  val="${line#*:}"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  [[ -n "$val" && "$val" != YOUR_* ]] || continue
  printf '%s\t%s\n' "$key" "$val"
done < "$file"
