# Baseline — archlens.dev

| Field | Value |
|-------|--------|
| Zone ID | `a60606cf6d3627b9100e2b430dbe0870` |
| Account ID | `fe0bb0a89551958509fe4d65883026cc` |
| Type / status | `full` / `active` |
| Name servers | `lauryn.ns.cloudflare.com`, `tosana.ns.cloudflare.com` |
| Pulumi | `mzworthington/edge-dns/archlens.dev` |

Managed: `cloudflare.Zone` (`manageSettings=false`) and `cloudflare.BotManagement` (`aiReadAccess: true`). Agents and search crawlers may fetch pages. Product DNS and Pages stay in the product repo. The bot resource is zone-wide.
