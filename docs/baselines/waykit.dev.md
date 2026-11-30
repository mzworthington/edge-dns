# Baseline — waykit.dev

| Field | Value |
|-------|--------|
| Zone ID | `45dfea5a86a5b5834a913c13ae3a112d` |
| Account ID | `fe0bb0a89551958509fe4d65883026cc` |
| Type / status | `full` / `active` (Cloudflare Registrar) |
| Name servers | `lauryn.ns.cloudflare.com`, `tosana.ns.cloudflare.com` |
| Pulumi | `mzworthington/edge-dns/waykit.dev` |
| Origin | GitHub Pages (`githubPages: mzworthington.github.io`) |

Managed: `cloudflare.Zone` + GitHub Pages origin DNS + Web Analytics / RUM (`manageSettings=false`) + first-party beacon host on `insights.waykit.dev` + `cloudflare.BotManagement` (`aiReadAccess: true`). Site deploy and the grey-cloud RUM snippet stay in the `waykit` GitHub Actions. Copy stack output `webAnalyticsSnippet` into `web/src/layouts/SiteLayout.astro` after the first apply.

Product custom domain: [github-pages-origin.md](../github-pages-origin.md). Import this existing registrar zone; do not create a second zone.

```bash
export CLOUDFLARE_API_TOKEN=…
pulumi stack select waykit.dev   # or init; accountId is in zones.yaml
pulumi import --yes --generate-code=false \
  'cloudflare:index/zone:Zone' waykit-dev-zone \
  45dfea5a86a5b5834a913c13ae3a112d
```
