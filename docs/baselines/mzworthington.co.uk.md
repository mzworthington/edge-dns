# Baseline — mzworthington.co.uk

| Field | Value |
|-------|--------|
| Zone ID | `5b5c9fb678d8c2139519c278dadb57ef` |
| Account ID | `fe0bb0a89551958509fe4d65883026cc` |
| Type / status | `full` / `active` |
| Name servers | `cass.ns.cloudflare.com`, `kyrie.ns.cloudflare.com` |
| Pulumi | `mzworthington/edge-dns/mzworthington.co.uk` |

Managed: `cloudflare.Zone` (`manageSettings=false`) and `cloudflare.BotManagement` (`aiReadAccess: true`). Agents and search crawlers may fetch pages. Product subdomain DNS (e.g. react-cloudflare-template) stays in product repos. The bot resource is zone-wide.

TXT `_visual-studio-marketplace-matthewzworthington` verifies the Visual Studio Marketplace publisher. The value lives in [`zones.yaml`](../../zones.yaml).
