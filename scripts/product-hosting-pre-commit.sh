#!/usr/bin/env bash
# Product pre-commit: when infra/cloudflare/hosting.yaml is staged, run the
# same scalar walker CI uses (stub pulumi, so a YAML list cannot become a flag)
# and typecheck that package when it defines the script.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"

if ! git diff --cached --name-only | grep -qx 'infra/cloudflare/hosting.yaml'; then
  exit 0
fi

edge_scripts="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
apply="$edge_scripts/apply-hosting-yaml-config.sh"
if [[ ! -f "$apply" ]]; then
  echo "Missing $apply" >&2
  exit 1
fi

stub="$(mktemp -d)"
trap 'rm -rf "$stub"' EXIT
cat > "$stub/pulumi" << 'EOF'
#!/bin/sh
for arg in "$@"; do
  case "$arg" in
    -*)
      echo "hosting.yaml passed a Pulumi flag: $*" >&2
      exit 1
      ;;
  esac
done
exit 0
EOF
chmod +x "$stub/pulumi"

PATH="$stub:$PATH" bash "$apply" "$root/infra/cloudflare/hosting.yaml"

pkg="$root/infra/cloudflare/package.json"
if [[ -f "$pkg" ]] && grep -q '"typecheck"' "$pkg"; then
  (cd "$root/infra/cloudflare" && pnpm typecheck)
fi
