#!/usr/bin/env bash
# Apply Bitwarden secrets to GitHub Actions and the product Pulumi stack.
# cmd/setup-cloudflare-hosting injects those secrets, then calls this script.
# Does not create Cloudflare resources and does not run pulumi up.
set -euo pipefail

die() { echo "✗ $*" >&2; exit 1; }

: "${CLOUDFLARE_API_TOKEN:?Add CLOUDFLARE_API_TOKEN to the bws project}"
: "${PULUMI_ACCESS_TOKEN:?Add PULUMI_ACCESS_TOKEN to the bws project}"
: "${DOMAIN:?Set DOMAIN (existing Cloudflare zone name)}"
: "${PULUMI_STACK:?Set PULUMI_STACK}"
: "${PRODUCT_ROOT:?Set PRODUCT_ROOT}"

WORK_DIR="${WORK_DIR:-infra/cloudflare}"
hosting="${PRODUCT_ROOT}/${WORK_DIR}/hosting.yaml"
[[ -f "$hosting" ]] || die "Missing ${WORK_DIR}/hosting.yaml"

read_hosting() {
  awk -F': *' -v key="$1" '$1 == key { print $2; exit }' "$hosting"
}
account_id="$(read_hosting accountId)"
zone_id="$(read_hosting zoneId)"
[[ -n "$account_id" && "$account_id" != YOUR_* ]] || die "Set accountId in ${WORK_DIR}/hosting.yaml"
[[ -n "$zone_id" && "$zone_id" != YOUR_* ]] || die "Set zoneId in ${WORK_DIR}/hosting.yaml"

for c in gh pulumi jq curl; do
  command -v "$c" >/dev/null || die "Missing: $c"
done

echo "→ Zone ${DOMAIN}"
zone=$(curl -fsS -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
  "https://api.cloudflare.com/client/v4/zones?name=${DOMAIN}")
id=$(jq -r '.result[0].id // empty' <<<"$zone")
name=$(jq -r '.result[0].name // empty' <<<"$zone")
status=$(jq -r '.result[0].status // empty' <<<"$zone")
[[ -n "$id" ]] || die "No Cloudflare zone named ${DOMAIN} (create it in edge-dns first)"
[[ "$id" == "$zone_id" ]] || die "zoneId in ${WORK_DIR}/hosting.yaml does not match zone ${DOMAIN}"
echo "  ${name} (${status})"
[[ "$status" == "active" ]] || die "Zone ${DOMAIN} must already be active on Cloudflare (managed by edge-dns)"

echo "→ GitHub Actions secrets"
(
  cd "$PRODUCT_ROOT"
  printf '%s' "$CLOUDFLARE_API_TOKEN" | gh secret set CLOUDFLARE_API_TOKEN
  printf '%s' "$PULUMI_ACCESS_TOKEN" | gh secret set PULUMI_ACCESS_TOKEN
)
echo "→ Pages project and hostnames stay in ${WORK_DIR}/hosting.yaml"

infra="${PRODUCT_ROOT}/${WORK_DIR}"
echo "→ Pulumi stack ${PULUMI_STACK} (${WORK_DIR})"
pulumi --cwd "$infra" stack select "$PULUMI_STACK" 2>/dev/null \
  || pulumi --cwd "$infra" stack init "$PULUMI_STACK"
pulumi --cwd "$infra" config set accountId "$account_id"
pulumi --cwd "$infra" config set zoneId "$zone_id"
pulumi --cwd "$infra" config set --secret cloudflare:apiToken "$CLOUDFLARE_API_TOKEN"

echo "Done. Run 'cd ${WORK_DIR} && pulumi up' or merge to main (CI runs pulumi + deploy)."
echo "Pages project and hostnames: ${WORK_DIR}/hosting.yaml"
echo "Zone owner:    mzworthington/edge-dns (do not create zones from product CI)."
