# Agent Handshake

Standards and lifecycle agents live in `~/.agents` ([Waykit](https://github.com/mzworthington/waykit)).

Start from `~/.agents/AGENTS.md`. Do not bulk-read philosophy, SOPs, or skills. Do not copy the kit routing table into this file.

## Project notes

- This repo owns **zones and baselines**, **org vanity redirects** ([docs/org-redirects.md](docs/org-redirects.md)), **GitHub Pages origin DNS** when `githubPages` is set ([docs/github-pages-origin.md](docs/github-pages-origin.md)), plus **shared Cloudflare CI/bootstrap tooling** for product repos. It does **not** own Cloudflare Pages/Workers/R2 product resources. **Exception:** the first-party Web Analytics beacon Worker on `insights.<zone>` for `githubPages` origins.
- Product consumers: [docs/reusable-cloudflare-ci.md](docs/reusable-cloudflare-ci.md), [examples/product-cloudflare/](examples/product-cloudflare/).
- Conventional commit-msg: `.githooks/commit-msg` (`git config core.hooksPath .githooks` once per clone).

## Toolchain

Declared in `mise.toml` (Node, pnpm). One Pulumi project at repo root (`edge-dns`); stack name = domain. Shared component: `components/zone`.

MCP: kit `default` in `.cursor/mcp.json`. Do not stack Cloudflare onto that file. For live CF work, `wk mcp cloudflare-ops --project`, then restore `wk mcp default --project`.

Before handover: `pnpm install && pnpm typecheck && pulumi preview` (with stack selected).
