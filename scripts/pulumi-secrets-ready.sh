#!/usr/bin/env bash
# Gate Pulumi jobs when Actions secrets are absent (Dependabot, forks).
# Writes ready=true|false to $GITHUB_OUTPUT. Exits 1 on main push/dispatch
# when a secret is missing. Pull requests only record ready=false.
set -euo pipefail

ready=true
for name in PULUMI_ACCESS_TOKEN CLOUDFLARE_API_TOKEN; do
  if [[ -z "${!name:-}" ]]; then
    echo "::notice::${name} is not available in this workflow run (common for Dependabot and fork PRs)."
    ready=false
  fi
done

if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "ready=${ready}" >> "$GITHUB_OUTPUT"
fi

if [[ "$ready" != true ]]; then
  ref="${GITHUB_REF:-}"
  event="${GITHUB_EVENT_NAME:-}"
  if [[ "$ref" == "refs/heads/main" && ( "$event" == "push" || "$event" == "workflow_dispatch" ) ]]; then
    echo "::error::Pulumi secrets are required on main. Set repository (or Dependabot) secrets: PULUMI_ACCESS_TOKEN, CLOUDFLARE_API_TOKEN."
    exit 1
  fi
  echo "::notice::Skipping Pulumi preview/apply — secrets not available."
fi
