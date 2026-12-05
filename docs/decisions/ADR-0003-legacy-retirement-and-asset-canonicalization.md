# ADR-0003: Legacy Root Retirement and Owner Asset Canonicalization

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

Following completion and visual parity acceptance of Phase 4 (`apps/web`) and Phase 5 (`apps/admin`), the repository root still contained legacy static files (`index.html`, `script.js`, `style.css`, `3d_background.js`, `api/submit.js`, `portfolio_assets/`) carrying template identity details unrelated to `Chandraprakash C` (`0xchandru`).

## Decision

1. Retain the untouched pre-migration snapshot safely on Git branch `backup/legacy-baseline`.
2. Remove `portfolio_assets/` and all third-party template identity files from the working tree (`main`), keeping `assets to be used/` as the source asset folder synced into `apps/web/public/`.
3. Move superseded scratch/archive files into `others/` and ignore `others/` in `.gitignore`.
4. Remove `legacy:validate` from root CI scripts so `pnpm check` validates active monorepo targets cleanly.

## Consequences

- Zero third-party identity strings or images remain in tracked repository files.
- `backup/legacy-baseline` remains available in Git history for reference without polluting production deployments.
