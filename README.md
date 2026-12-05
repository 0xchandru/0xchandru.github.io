# Chandraprakash C (`0xchandru`) — Portfolio Platform

Personal portfolio platform and private CMS control plane for **Chandraprakash C (`0xchandru`)**, Full-Stack Developer based in Tamil Nadu, India.

## Identity & Verified Channels

- **Name:** Chandraprakash C
- **Handle:** `0xchandru`
- **Primary Role:** Full-Stack Developer
- **Secondary Positioning:** Cybersecurity & Blue Team fundamentals informing secure engineering architecture
- **Website:** https://chandraprakash.me
- **Admin:** https://admin.chandraprakash.me
- **API:** https://api.chandraprakash.me
- **GitHub:** https://github.com/0xchandru
- **TryHackMe:** https://tryhackme.com/p/0xchandru
- **Email:** chandraprakash.codes@gmail.com

## Monorepo Architecture

```text
├── apps/
│   ├── web/        # Next.js App Router public portfolio website
│   ├── api/        # Express 5 + PostgreSQL/Supabase REST API & outbox worker
│   └── admin/      # React + Vite private Admin Portal & CMS
├── packages/
│   ├── shared/     # Browser-safe Zod schemas, contracts & canonical constants
│   └── config/     # Shared ESLint & TypeScript configs
├── supabase/       # Ordered PostgreSQL migrations, repeatable seeds, policies & SQL tests
├── assets to be used/ # Owner icons & profile imagery (synced into apps/web/public)
├── docs/           # Architecture & security ADRs
└── tests/          # Playwright end-to-end tests
```

## Development & Verification Commands

- Install dependencies: `pnpm install`
- Run full monorepo check suite: `pnpm check`
- Verify database migrations, seeds, and RLS policies: `pnpm db:verify`
- Run local apps in development: `pnpm dev`
