# Performance audit

Measurements are bytes on disk, uncompressed. The baseline was the existing working tree, including uncommitted user changes. Project size excludes .git, node_modules and .next; it includes src.zip. After-build project size also includes newly generated TypeScript incremental metadata, so it is not a like-for-like source-size comparison.

| Measurement | Before | After |
| --- | ---: | ---: |
| Project (excluding .git, node_modules, .next) | 12,372,334 | 12,697,167 |
| src | 5,562,065 | 5,562,615 |
| public | 2,124,926 | 2,124,926 |
| node_modules | 698,022,014 | 609,739,431 |
| .next/static/chunks | 5,469,702 | 5,485,757 |
| .next/static | 5,753,273 | 5,769,328 |

Static chunk totals include all routes, not the downloaded bytes for any particular route. No browser or bundle analyzer measurement was performed. The package removal and npm's offline reconciliation both affect node_modules size; the difference cannot be attributed exclusively to react-icons.

## Package references

Counts below are import/require occurrences in repository JS/TS files after changes (excluding node_modules, .next, .git, .agents, and .codex). Subpath imports count for their owning package. This is not runtime profiling; config, CSS, command-line and implicit TypeScript uses are noted separately. Before changes react-icons had three imports and lucide-react had one fewer.

| Package | Code imports | Other use |
| --- | ---: | --- |
| laravel-echo | 1 | Dynamically imported by support realtime |
| lucide-react | 244 | Next optimizes its imports by default |
| next | 143 | CLI and Next configuration |
| next-intl | 280 | Configuration plugin |
| pusher-js | 1 | Dynamically imported by support realtime |
| react | 265 | Framework runtime |
| react-dom | 8 | Framework runtime |
| react-icons | 0 | Removed; previously three imports |
| server-only | 67 | Server boundary marker |
| zod | 62 | Validation |
| @tailwindcss/postcss | 0 | postcss.config.mjs configuration |
| @types/node | 0 | TypeScript ambient declarations |
| @types/react | 0 | TypeScript ambient declarations |
| @types/react-dom | 0 | TypeScript ambient declarations |
| eslint | 1 | lint command and config |
| eslint-config-next | 2 | ESLint configuration |
| pdf-parse | 1 | scripts/extract-pdfs.mjs |
| tailwindcss | 0 | CSS import and PostCSS configuration |
| typescript | 0 | tsc command and tooling |

Runtime-loaded dependencies cannot safely be judged unused solely by these counts. The support notifier keeps a socket open across the app; loading the realtime chunks only on the support route would change that feature.

## Largest sources and client components

The largest 15 source files at baseline, in bytes (C = client component):

| File | Bytes | Client |
| --- | ---: | :---: |
| src/features/deposits/savings/components/DepositAccountForm.tsx | 90,613 | C |
| src/features/los/components/LosApplicationDrawer.tsx | 72,993 | C |
| src/features/onboarding/member-registration/components/MemberRegistrationForm.tsx | 50,994 | C |
| src/features/los/components/LosApplicationFormModal.tsx | 48,665 | C |
| src/features/master/components/BranchVaultMasterView.tsx | 41,997 | C |
| src/features/onboarding/group-management/components/GroupManagementForm.tsx | 40,549 | C |
| src/features/customer-kyc/components/CustomerKycModals.tsx | 38,520 | C |
| src/features/deposits/savings/services/deposit-account.service.ts | 34,378 | |
| src/features/deposits/savings/components/DepositAccountViewModal.tsx | 31,991 | C |
| src/features/customer-kyc/components/CustomerKycView.tsx | 31,637 | C |
| src/features/master/components/CoaLedgerPanels.tsx | 31,563 | C |
| src/features/deposits/savings-transaction/components/SavingsTransactionView.tsx | 31,110 | C |
| src/features/legacy-opening/TermDepositOpening.tsx | 30,710 | C |
| src/features/los/components/LosModals.tsx | 30,134 | C |
| src/features/master/virtual-ac-config/components/VirtualAccountConfigForm.tsx | 30,077 | C |

The next largest client component, which completes the largest 15 client components, is src/features/onboarding/share-subscription/components/ShareSubscriptionView.tsx (29,472 bytes).

Largest assets: public/floginpagebg.png 1,562,847; public/PrioSuiteLogo.png 200,024; public/PrioSuite_Favicon_Pack/favicon-512x512.png 155,167; src/app/favicon.ico 136,491; public/PrioSuite_Favicon_Pack/favicon.ico 136,491; favicon-192x192.png 29,762; src/app/globals.css 28,485; apple-touch-icon.png 26,884 bytes. Locale JSON files: en 242,032; bn 403,231; hi 387,507; or 403,276 bytes. The two ICO files are not identical paths: one is an app metadata route asset and the other a public asset.

## Findings and changes

- Root, locale and authenticated layouts awaited independent reads sequentially; each pair now runs concurrently.
- Secondary sidebar links used default prefetch; leaf and nested links now opt out, while primary navigation retains default behavior.
- Member-registration form and drawer were statically imported despite conditional rendering. They are now dynamically imported on use.
- The existing app-wide route skeleton is reused by module loading boundaries.
- The locale provider passes the full translation catalog to clients; safe per-route catalog partitioning still needs a complete usage map and measurement.
- Menu requests already use in-flight deduplication and scoped local storage; application option batching already exists on several screens. Broad TTL caching, invalidation, screen-by-screen render profiling, API waterfall analysis and asset/dead-code removal remain incomplete.
- The installed Next.js documentation lists lucide-react as optimized by default, so an explicit config duplicate was not added. Image and compression defaults were already unchanged.
- Native @next/swc, @parcel/watcher and unrs-resolver loaded successfully. The installed @swc/core binding failed to load; it belongs to next-intl's optional message extractor, and production compilation succeeds with Next's own SWC. The install-script policy was not changed without proving the cause or the security implications.

## Verification and limitations

Baseline and final production builds completed. Final typecheck passed. Repository-wide lint returned 192 errors and 108 warnings across existing files, including react-hooks rules and explicit any types; no lint rules were disabled. No browser check, network trace, visual comparison, automated business-flow regression suite, per-route bundle analysis, or end-to-end API validation was performed. Therefore zero regressions and the full audit objectives are not established.


## Follow-up optimization pass

The following measurements compare the working tree at the start of this pass with the final build of this pass. Sizes are bytes, uncompressed. The before and after route figures sum the unique chunks listed under that page's `entryJSFiles` in its Next.js client-reference manifest. This is a reproducible build-manifest estimate, **not** a browser network measurement: it excludes any runtime assets not included in that list and does not account for compression, browser cache, speculative prefetch or actual interaction. Group-management was not included in the baseline manifest capture.

| Route | Before | After |
| --- | ---: | ---: |
| deposits/savings | 1,193,469 | 1,194,418 |
| deposits/fd | 1,193,469 | 1,194,418 |
| deposits/fd-settlement | 1,171,518 | 1,172,153 |
| deposits/savings-transaction | 1,186,756 | 1,187,610 |
| onboarding/member-registration | 1,249,432 | 1,250,297 |
| los/applications | 1,416,293 | 1,186,840 |
| lms/disbursement | 1,198,147 | 1,198,964 |
| master/charges-setup | 1,298,816 | 1,299,607 |

| Directory | Before | After |
| --- | ---: | ---: |
| src | 5,562,615 | 5,443,444 |
| public | 2,124,926 | 2,124,926 |

Changes in this pass:

- `src/lib/client/request-dedupe.ts`: scopes master lookup keys by stored tenant, user, branch and roles; preserves in-flight deduplication; supports clearing exact keys across scopes. Branch, roles and deposit/loan scheme lists now use five-second TTLs and return cloned data. Scheme save/status mutations now invalidate the cache; branch and role mutations already invalidated it. Login and logout clear the request cache. States already had a five-second TTL. Scope relies on client-stored identity and is not a substitute for backend authorization.
- `src/features/master/appl-options/services/appl-options-client.ts`: single and batch GETs share the dedupe cache for five seconds. Savings-account filters, savings transactions, and share subscriptions batch their paired option groups, falling back to independent requests if the batch fails so partial results remain available.
- `src/features/navigation/services/menu-client.ts`: adds a five-second per-user/tenant/role/language success cache with generation-based invalidation. Role and role-menu mutations invalidate it. The existing global support notifier and its dynamic realtime imports were not changed.
- `src/features/onboarding/member-registration/components/MemberRegistrationView.tsx`: aborts outstanding member-list requests when filters change or the component unmounts. `DepositAccountFilters.tsx` memoizes the derived scheme list.
- `src/features/onboarding/group-management/components/GroupManagementView.tsx`: loads the conditional group form and drawer on demand. `src/features/los/components/LosApplicationsView.tsx`: defers the application form and drawer until first opened and retains each mounted component thereafter.
- `src/app/api/menu/route.ts` and `src/app/api/dashboard/route.ts`: pass the already verified session token to their respective services, avoiding a second session decode while retaining role/branch checks and upstream unauthorized handling. No public cache headers were added to authenticated tenant-specific endpoints.
- `src/app/favicon.ico`: reduced from 136,491 to 12,948 bytes, retaining 16, 32, 48, 64, 128 and 256 pixel frames. The 48?256 pixel frames use a 16-colour palette; the 16 and 32 pixel PNG frames come from the existing favicon pack. Frame dimensions were validated. No other assets or dead code were removed.

Verification: `npm run typecheck` and `npm run build` both passed after the changes. A focused deduplication check covered concurrent requests, a TTL hit, targeted invalidation and tenant isolation. No browser/network trace or complete business-flow regression suite was run.

Remaining work: the full requested screen-by-screen render audit, broad modal/tab deferral, complete search cancellation coverage, additional independent upstream request parallelization, request-level session reuse for the remaining API routes, comprehensive mutation invalidation across all tabs/sessions, and evidence-based dead CSS/component/asset removal have not been completed. No non-user-specific master endpoint was established as safe for public caching. The manifest estimates above do not establish actual initial JS transfer sizes or zero functional regressions.


## Frontend and client-fetch pass

This pass did not modify public assets or API route handlers. The before and after values are the sum of uncompressed chunks listed for each route's page in Next's `entryJSFiles` client-reference manifest. They are build-manifest estimates, not measured initial network transfer; they exclude assets outside that list and do not account for compression, browser cache, or prefetch. The baseline for the dynamic FD settlement account route was not captured before the build was replaced.

| Route | Before (bytes) | After (bytes) |
| --- | ---: | ---: |
| deposits/savings | 1,194,418 | 1,182,008 |
| deposits/fd | 1,194,418 | 1,182,008 |
| deposits/fd-settlement | 1,172,153 | 1,159,620 |
| deposits/fd-settlement/[accountId] | unavailable | 1,168,108 |
| deposits/savings-transaction | 1,187,610 | 1,175,664 |
| deposits/member-ledger | 1,170,892 | 1,164,961 |
| onboarding/member-registration | 1,250,297 | 1,217,494 |
| onboarding/group-member-mapping | 1,172,255 | 1,139,140 |
| lms/disbursement | 1,198,964 | 1,171,264 |
| master/charges-setup | 1,299,607 | 1,299,701 |

Exact files modified in this pass:

- `src/features/deposits/components/DepositsSavingsView.tsx`: deferred the account detail modal until first use; aborts obsolete account-list and detail lookups.
- `src/features/deposits/components/DepositsMemberLedgerView.tsx`: deferred the conditional print preview; aborts obsolete account and transaction lookups.
- `src/features/deposits/savings-transaction/components/SavingsTransactionView.tsx`: deferred the conditional print report and the account picker, retaining picker state after it is first opened.
- `src/features/deposits/savings-transaction/components/AccountPickerModal.tsx`: aborts customer searches when the modal closes or its query changes.
- `src/features/deposits/savings/services/deposit-account-client.ts`: accepts an optional abort signal. Requests with a signal bypass shared in-flight deduplication so cancellation cannot affect another consumer; existing callers without a signal retain their previous behavior.
- `src/features/deposits/savings-transaction/services/savings-transaction-client.ts`: accepts optional abort signals for customer and transaction reads.
- `src/features/deposits/fd-settlement/components/FdSettlementView.tsx` and `FdSettlementAccountView.tsx`: deferred the shared receipt and rejection dialogs until first use, retaining their mounted state afterward.
- `src/features/onboarding/member-registration/components/MemberRegistrationView.tsx`: deferred member KYC and location dialogs until first use, retaining their mounted state afterward.
- `src/features/onboarding/group-member-mapping/components/GroupMemberMappingView.tsx`: deferred the membership dialog module until first use, retaining mounted dialogs thereafter.
- `src/features/lms/disbursement/components/LmsDisbursementView.tsx`: deferred the add, detail, and approval dialogs until each is first opened, retaining their mounted state afterward.
- `src/features/master/charges-setup/components/ChargesSetupView.tsx`: fetches three option groups with the existing batch endpoint; falls back to individual reads on failure or empty groups to preserve the existing individual error behavior.
- `src/features/master/center/services/center-client.ts`: enables the existing tenant-scoped cache for five seconds on center reads, returning a clone. Existing successful create/update paths invalidate the shared cache.

Verification: `npm run typecheck` and `npm run build` passed after these changes. No browser or end-to-end business workflow checks were run. Existing list debounce, cancellation, and memoization were retained where observed; this pass does not establish that every remaining screen has been profiled or that every search and mutation path supports cancellation and cross-session invalidation. The full requested frontend audit and zero-regression guarantee remain unverified.


## Bounded asset, route and CSS pass

All sizes below are bytes on disk. Before counts are the working tree at the start of this pass. The login background and logo retain their original paths and PNG content types because their references are in React components, which this pass was instructed not to change. The palette-compressed PNGs were visually compared to the originals; the more aggressive 16-colour versions visibly degraded the background and logo, so their requested size targets were not reached.

| File or total | Before | After |
| --- | ---: | ---: |
| public/ total | 2,124,926 | 579,146 |
| public/floginpagebg.png | 1,562,847 | 431,635 |
| public/PrioSuiteLogo.png | 200,024 | 52,987 |
| public/PrioSuite_Favicon_Pack/favicon.ico | 136,491 | 12,948 |
| public/PrioSuite_Favicon_Pack/favicon-512x512.png | 155,167 | 14,493 |
| src/app/globals.css | 28,485 | 28,092 |

The background, logo and 512px icon retain their original pixel dimensions; the icon remains a transparent PNG. The public ICO uses the previously optimized app favicon and contains validated 16, 32, 48, 64, 128 and 256 pixel frames. Deleted unreferenced Next.js template assets: `public/next.svg`, `public/globe.svg`, `public/window.svg`, `public/file.svg`, and `public/vercel.svg`. Repository references, manifest and service worker were searched; external direct links cannot be ruled out.

CSS audit: removed the unused `.auth-select` rule after checking repository references and dynamic class construction. Retained utility overrides whose classes can be assembled dynamically or applied externally.

The following exact API routes now execute inside a request-local session cache, so their auth checks and feature services share the same session lookup without modifying API payloads or passing a token through every intermediate service:

- `src/app/api/onboarding/member-registration/route.ts`
- `src/app/api/onboarding/group-member-mapping/route.ts`
- `src/app/api/onboarding/member-kyc/route.ts`
- `src/app/api/onboarding/member-location/route.ts`
- `src/app/api/deposits/accounts/route.ts`
- `src/app/api/deposits/fd-settlement/route.ts`
- `src/app/api/deposits/savings-transactions/route.ts`
- `src/app/api/deposits/member-ledger/route.ts`
- `src/app/api/los/applications/route.ts`
- `src/app/api/lms/disbursements/route.ts`
- `src/app/api/lms/loan-accounts/route.ts`

`src/lib/auth/session.ts` uses Node AsyncLocalStorage to isolate the memoized promise per request, and invalidates it on session set or clear. A focused mocked check covered concurrent request isolation, concurrent/repeated lookups, and clearing a session. The explicit session-token approach in menu and dashboard is unchanged. The sequential upstream calls reviewed in these handlers either depend on a prior result or enforce authorization before accessing or mutating tenant data; no such calls were parallelized and no public cache headers were added.

Verification: `npm run typecheck` and `npm run build` both passed after this pass. No browser or live-backend workflow tests were run, so zero functional regressions are not independently established.
