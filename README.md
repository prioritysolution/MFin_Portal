# MFin Portal

Next.js App Router portal (BFF) for eZi-Micro / MFin, backed by Laravel APIs.

## Docs

| Document | Purpose |
|----------|---------|
| [`docs/PROGRESS.md`](./docs/PROGRESS.md) | **Progress tracker** — done, rationale, remaining work |
| [`PROJECT_BLUEPRINT.md`](./PROJECT_BLUEPRINT.md) | Architecture standard |
| [`AGENTS.md`](./AGENTS.md) | AI / contributor rules |
| [`apilist.txt`](./apilist.txt) | Documented Laravel API contracts |

## Getting Started

```bash
npm install
cp .env.example .env.local   # fill server secrets — never commit real secrets
npm run dev
```

Open [http://localhost:3001](http://localhost:3001).

## Scripts

```bash
npm run dev        # development
npm run build      # production build
npm run start      # start production server
npm run typecheck  # TypeScript
npm run lint       # ESLint
```

## Security notes

- Laravel Bearer tokens stay in an httpOnly sealed session cookie (server-side only).
- Browser calls same-origin `/api/*` BFF routes only.
- Set the server-only `FRONTEND_PROXY_SECRET` to the same value configured in Laravel. Use at least 32 printable ASCII characters without leading or trailing whitespace; a randomly generated hexadecimal value is suitable. Never put the value in a `NEXT_PUBLIC_` variable or commit it. Until the secret is configured, the portal omits the proxy key so the disabled backend gate continues to work.
- Use HTTPS or a trusted private connection to Laravel. Enable Laravel's `FRONTEND_PROXY_ENABLED` only after the portal, field-agent app, and all other API clients have been migrated and tested. Bearer authentication and authorization remain required.
- See `docs/PROGRESS.md` §3.6 and §4 for current security decisions and gaps.
