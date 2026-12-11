<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


# MFIN Portal

Production Next.js app. Backend is Laravel. Auth and protected APIs go through the BFF only. Do not invent endpoints, mock APIs, or a second auth mechanism. Map APIs in the feature service layer and route browser GET/mutation calls through `src/lib/client` (`bffGet`, `bffMutate`, `dedupeRequest`, `MASTER_CACHE_TTL`, `MASTER_CACHE_PREFIX`, `clearDedupe`) so requests share in-flight deduplication, per-subscriber `AbortSignal` forwarding, scoped cache isolation, and targeted mutation invalidation. Forward `request.signal` through BFF handlers to `api.get`. Never cache balances, KYC documents, transactions, or approval queues. Reuse `src/components/shared`, `src/components/shared/search`, `src/features/lookups`, `src/hooks`, and existing tokens — do not duplicate search, picker, or master selector components across features. No new UI library without approval.

Locales: `en`, `bn`, `hi`, `or`. Lazy-load heavy tab modules, report viewers, and modals via `next/dynamic`; preserve unsaved financial draft state across tab transitions and isolate typed form state from history tables. Run typecheck, lint, tests, build, or a browser check only when the user asks. Do not open the browser on your own.