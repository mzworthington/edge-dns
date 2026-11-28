# edge-dns

[![CI](https://img.shields.io/github/actions/workflow/status/mzworthington/edge-dns/pulumi.yml?branch=main&style=for-the-badge&logo=github-actions&label=CI)](https://github.com/mzworthington/edge-dns/actions/workflows/pulumi.yml)
[![Quality gate](https://img.shields.io/sonar/alert_status/mzworthington_edge-dns?server=https%3A%2F%2Fsonarcloud.io&style=for-the-badge&logo=sonarqube)](https://sonarcloud.io/summary/new_code?id=mzworthington_edge-dns)

Org Cloudflare **control plane**: zones, nameservers, DNSSEC, and shared zone baselines (TLS/WAF defaults). Also the **home** for shared Cloudflare GitHub Actions and product bootstrap scripts.

Product repos that publish on Cloudflare own Pages/Workers/R2 and DNS for their hostnames. This repo does **not** create Cloudflare Pages projects. **Exception:** when `githubPages` is set in [`zones.yaml`](zones.yaml), this repo owns apex/www DNS pointing at GitHub Pages, the zone Web Analytics / RUM site, and a first-party RUM proxy Worker on `insights.<zone>` ([github-pages-origin.md](docs/github-pages-origin.md)).

See [docs/ownership.md](docs/ownership.md), [docs/org-redirects.md](docs/org-redirects.md), [docs/github-pages-origin.md](docs/github-pages-origin.md), [docs/reusable-cloudflare-ci.md](docs/reusable-cloudflare-ci.md), [docs/add-zone.md](docs/add-zone.md), [docs/add-product-dns.md](docs/add-product-dns.md), [docs/decisions.md](docs/decisions.md).

## Layout

```text
components/zone/              # ManagedZone + CanonicalRedirect + GitHubPagesOrigin
index.ts                      # one program; stack name = domain
zones.yaml                    # inventory: zones, roles, vanity redirects (CI matrix)
zones.ts                      # load/validate zones.yaml for Pulumi
docs/baselines/               # per-zone snapshots
.github/actions/              # reusable composite actions (zones + products)
.github/workflows/            # edge-dns CI + reusable product Pulumi workflow
cmd/setup-cloudflare-hosting   # product bootstrap; put cmd/ on PATH
scripts/zones-matrix.cjs      # emit stack list JSON from zones.yaml
examples/product-cloudflare/  # thin CI workflow to copy into product repos
```

## Stacks (one per zone)

Declared in [`zones.yaml`](zones.yaml) (source of truth; CI matrix + vanity redirects). Bulk onboard: [`scripts/bootstrap-zones.sh`](scripts/bootstrap-zones.sh) ([add-zone.md](docs/add-zone.md)).

| Stack (domain) | Role |
|----------------|------|
| `archlens.dev` | product |
| `waykit.dev` | product — Waykit (GitHub Pages origin DNS here) |
| `eval-driven.dev` | vanity → `waykit.dev` ([org-redirects](docs/org-redirects.md)) |
| `eval-driven-development.dev` | vanity → `waykit.dev` ([org-redirects](docs/org-redirects.md)) |
| `lang-cli.dev` | vanity → `waykit.dev` ([org-redirects](docs/org-redirects.md)) |
| `lan-cli.dev` | vanity → `waykit.dev` ([org-redirects](docs/org-redirects.md)) |
| `matthewworthington.com` | vanity → `mzworthington.co.uk` ([org-redirects](docs/org-redirects.md)) |
| `mzworthington.com` | vanity → `mzworthington.co.uk` ([org-redirects](docs/org-redirects.md)) |
| `mzworthington.co.uk` | product — personal / blog (DNS/Pages in mzworthington repo) |
| `romini.party` | product — RoMini (zone here; hostname DNS in the RoMini repo) |
| *(GoDaddy onboard)* | see `zones.yaml` (`siliconpanda.*` deferred — Workspace mail) |

Fully qualified: `mzworthington/edge-dns/<domain>`.

## Local

```bash
pnpm install
export CLOUDFLARE_API_TOKEN=…   # Bitwarden project Worthington, or `bws run`
export PULUMI_ACCESS_TOKEN=…
pulumi stack select waykit.dev   # or init
pulumi preview
```

`accountId` lives in [`zones.yaml`](zones.yaml). The stack name is the zone name. Do not `pulumi config set` the API token.

Zone settings baselines are off by default (`manageSettings=false`) until the API token has Zone Settings Read/Write. See [docs/baselines/](docs/baselines/).

## CI (this repo)

Single workflow [`.github/workflows/pulumi.yml`](.github/workflows/pulumi.yml). Pull requests and pushes read one path list, [`.github/zone-preview-paths.txt`](.github/zone-preview-paths.txt). A change outside that list skips preview and apply. A manual run always previews.

1. **Matrix** — stack list from [`zones.yaml`](zones.yaml) via `scripts/zones-matrix.cjs` (install + unit tests)
2. **Secrets** — skip preview when `PULUMI_ACCESS_TOKEN` or `CLOUDFLARE_API_TOKEN` is missing (Dependabot and fork PRs). Fail on `main` if either is absent.
3. **Preview** — every branch (PR + push), all stacks in that matrix
4. **Manual gate** — GitHub Environment `pulumi-prod` (required reviewers)
5. **Apply** — `main` only, after preview succeeds and the environment is approved

## Shared Cloudflare tooling (product repos)

Prefer the reusable workflow + bootstrap shim. Details: [docs/reusable-cloudflare-ci.md](docs/reusable-cloudflare-ci.md). Copy-paste starters: [examples/product-cloudflare/](examples/product-cloudflare/).

```yaml
# product repo: .github/workflows/pulumi-cloudflare.yml
jobs:
  pulumi:
    uses: mzworthington/edge-dns/.github/workflows/product-pulumi-cloudflare.yml@main
    with:
      work-dir: infra/cloudflare
      stack-name: prod
      tooling-ref: main
    secrets: inherit
```

Or call the composite actions directly:

| Action | Use |
|--------|-----|
| [`setup-pulumi-cloudflare`](.github/actions/setup-pulumi-cloudflare) | Node/pnpm + product stack config |
| [`pulumi-rich-report`](.github/actions/pulumi-rich-report) | preview/up with diffs + Pulumi Cloud links |

```yaml
- uses: mzworthington/edge-dns/.github/actions/setup-pulumi-cloudflare@main
  with:
    work-dir: infra/cloudflare
    stack-name: prod
  env:
    PULUMI_ACCESS_TOKEN: ${{ secrets.PULUMI_ACCESS_TOKEN }}
    CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}

- uses: mzworthington/edge-dns/.github/actions/pulumi-rich-report@main
  with:
    command: preview
    stack-name: prod
    work-dir: infra/cloudflare
    comment-on-pr: ${{ github.event_name == 'pull_request' }}
  env:
    PULUMI_ACCESS_TOKEN: ${{ secrets.PULUMI_ACCESS_TOKEN }}
```

Pin workflow/`tooling-ref` (or action refs) to a commit SHA for a frozen consumer.
