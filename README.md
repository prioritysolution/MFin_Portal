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

## Self-hosted production

Use Node.js 20.9 or newer and deploy a production build made with the same application code. Run `npm run build` followed by `npm run start`; Next.js serves the app on `PORT` (3000 by default). Set `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_APP_ENV=production`, and a persistent `AUTH_SESSION_SECRET` of at least 32 characters in the deployment environment. Set `FRONTEND_PROXY_SECRET` when coordinating the optional Laravel proxy-key gate described below. Configure the required variables before building and starting the app.

The repository uses Next.js's built-in server and does not contain a custom `server.js`. If the hosting provider supplies a custom server, it must run with `NODE_ENV=production` against the built application; otherwise the example custom server selects development mode. Check the production server logs and environment configuration when diagnosing an error.

Install dependencies on the production server's own operating system and architecture. Do not copy `node_modules` from Windows to Linux or omit optional dependencies: `next-intl` loads `@parcel/watcher`, which needs its matching native package. From the deployed project directory, with the matching `package.json` and `package-lock.json`, run:

```bash
npm ci --include=dev --include=optional
node -e "require('@parcel/watcher'); console.log('Watcher loaded')"
npm run build
```

`npm ci` replaces the existing `node_modules` directory. Set `NODE_ENV=production` for the application process, then start it with `npm run start` or restart the hosting provider's existing Next.js application. If loading the watcher still fails, check the full server error and the server's CPU architecture and libc; the lockfile includes separate Linux glibc and musl packages.

## Security notes

- Laravel Bearer tokens stay in an httpOnly sealed session cookie (server-side only).
- Browser calls same-origin `/api/*` BFF routes only.
- Set the server-only `FRONTEND_PROXY_SECRET` to the same value configured in Laravel. Use at least 32 printable ASCII characters without leading or trailing whitespace; a randomly generated hexadecimal value is suitable. Never put the value in a `NEXT_PUBLIC_` variable or commit it. Until the secret is configured, the portal omits the proxy key so the disabled backend gate continues to work.
- Use HTTPS or a trusted private connection to Laravel. Enable Laravel's `FRONTEND_PROXY_ENABLED` only after the portal, field-agent app, and all other API clients have been migrated and tested. Bearer authentication and authorization remain required.
- See `docs/PROGRESS.md` §3.6 and §4 for current security decisions and gaps.
