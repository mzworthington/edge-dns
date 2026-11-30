# AI read access (`aiReadAccess`)

Code-owned equivalent of **Cloudflare Dashboard → Security → Settings → Bot traffic → AI Crawler and Agent access policies** for portfolio / product zones that should stay discoverable to AI-assisted search and agents.

## Inventory

Set `aiReadAccess: true` on a product zone in [`zones.yaml`](../zones.yaml). That creates `cloudflare.BotManagement` via [`aiReadBotSettings()`](../zones.ts).

Currently:

| Zone | `aiReadAccess` |
|------|----------------|
| `mzworthington.co.uk` | `true` |
| `archlens.dev` | `true` |
| `waykit.dev` | `true` |
| `romini.party` | `true` |
| `yusur.co.uk` | `true` |

Subdomains of those zones (e.g. `steerco.mzworthington.co.uk`, `monitor.mzworthington.co.uk`) inherit the zone bot policy.

## Dashboard → Pulumi mapping

| Dashboard policy | Desired value | `BotManagement` field |
|------------------|---------------|------------------------|
| Search | Allow (do not block) | `aisearch: "disabled"` |
| Agents (incl. personal agents) | Allow (do not block) | `aiUser: "disabled"` + `aiAgents.*.disabled` |
| Training | Allow (do not block) | `aiTraining: "disabled"` |
| Enable Bot Preference Sync | Off | `botPreferenceSyncEnabled: false` |
| Robots Access Control variant | Off | `cfRobotsVariant: "off"` |
| Managed robots.txt | Off | `isRobotsTxtManaged: false` |

`disabled` means Cloudflare does **not** apply the block/disallow rule. Training set to **Disallow** with Bot Preference Sync **on** prepends `User-agent: Google-Extended` / `Disallow: /` and causes `GOOGLE_EXTENDED_OPT_OUT` for Gemini and similar fetchers.

## Origin `robots.txt`

Product repos own origin robots. With preference sync off, Cloudflare serves the origin file unchanged. Prefer:

- **Allow** `Google-Extended`, `OAI-SearchBot`, `ChatGPT-User` (and similar retrieval / grounding tokens)
- **Disallow** bulk training scrapers such as `GPTBot`, `ClaudeBot`, `CCBot` when the product wants voluntary training opt-out without re-enabling managed robots

Do **not** turn Bot Preference Sync back on for these zones; manage crawler preferences in the repo instead.
