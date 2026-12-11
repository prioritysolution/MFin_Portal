# Phase 02 — API Performance Optimization, Caching & Request Management

## 1. Summary

Phase 02 builds on Phase 01's shared search and lookup foundation to eliminate duplicate in-flight browser requests, add scope-isolated in-memory TTL caching with targeted mutation invalidation for master lookups, forward HTTP cancellation (`AbortSignal`) end-to-end across BFF routes, harden alphanumeric/leading-zero and bounded exact lookups, and trim redundant page-load fetches.

---

## 2. Phase 01 Stabilization Fixes

- **Resolved `react-hooks/set-state-in-effect` errors** in:
  - `src/features/deposits/charge-posting/components/SingleChargePanel.tsx`
  - `src/features/deposits/interest-posting/components/SingleInterestPanel.tsx`
  - `src/features/onboarding/share-subscription/components/ShareSubscriptionFormModal.tsx`
  Replaced synchronous `setState` in `useEffect` with keyed settled state, render-time open reset, and `useMemo` derived collections without altering reset semantics or form payloads.
- **Preserved alphanumeric & leading-zero exact identifiers**:
  - `defaultIsExactLookupQuery` in `src/components/shared/search/types.ts` updated to `/^#?[A-Za-z0-9/-]*\d[A-Za-z0-9/-]*$/` so alphanumeric and zero-padded codes (e.g., `0042`, `MEM-001`, `M/24/009`) trigger exact lookup while plain alphabetic queries still respect `minChars`.
  - Prevented leading-zero coercion to numeric `memberId` / `customer_id` / `groupId` in `member-lookup.adapter.ts`, `customer-lookup.adapter.ts`, and `group-lookup.adapter.ts` using `/^[1-9]\d*$/`.

---

## 3. Request Infrastructure & Safe Deduplication

- **Upgraded `src/lib/client/request-dedupe.ts`**:
  - **Concurrent in-flight sharing with `AbortSignal`**: Identical concurrent GETs now share one upstream request even when callers supply independent `AbortSignal` instances. Aborting one subscriber rejects only that subscriber (`AbortError`); the shared upstream `AbortController` aborts only when active subscribers drop to `0`.
  - **Stale response & error protection**: Entry `generation` + `globalEpoch` counters prevent late or invalidated in-flight resolutions from populating cache. Rejected or aborted operations are never cached.
  - **Auth/tenant/branch/role isolation**: Keys are automatically scoped by `[orgId, userId, branchId, roleId, isAdmin, isHead, roles]` from `AUTH_USER_STORAGE_KEY` (`mfin.auth.user.v1`). Scope mismatches automatically drop stale caches; `storeAuthUser` and `clearStoredAuthUser` in `src/features/auth/utils/auth-user-storage.ts` also invoke `clearDedupe()` on user/branch/role switches and logout.
  - **Defensive cloning & prefix invalidation**: Cached/resolved values are cloned via `structuredClone` when cached/configured, and `clearDedupe("prefix:*")` invalidates targeted cache namespaces rather than wiping unrelated master entries.
- **Unified BFF client (`src/lib/client/bff-client.ts` & `src/lib/client/index.ts`)**:
  - Standardized `bffGet`, `bffMutate`, `buildBffSearchParams`, `parsePaginationMeta`, `parseBffEnvelope`, `isBffAbortError`, and `isBffClientError` (request timeouts, envelope unwrapping, error code normalization, `AbortSignal` forwarding, and declarative `invalidateKeys` on mutations).

---

## 4. Master-Data Cache & Invalidation Policy (`src/lib/client/cache-policy.ts`)

No financial balances, KYC documents, transactions, reports, approval queues, or ledger entries are cached across requests (`ttlMs: 0`), and no sensitive customer/financial data is persisted to `localStorage`.

| Master Dataset | Client Function(s) | TTL | Invalidation Prefix(es) on Mutation |
| --- | --- | --- | --- |
| Application options | `fetchApplOptions`, `fetchApplOptionsBatch` (primes single-group keys) | 600 s | `master:appl-options*` |
| States | `fetchStates` | 900 s | `master:states:*` |
| Organization profile | `fetchOrganization` | 300 s | `master:organization` |
| Financial years | `fetchFinYearList` | 300 s | `master:fin-year:*` |
| Branches | `fetchBranchList`, `fetchHeadOfficeExists` | 180 s | `master:branch:*` |
| Centers | `fetchCenterList` | 180 s | `master:center:*` |
| Account categories | `fetchAcctCategoryList` | 180 s | `master:acct-category:*`, `master:acct-head:*` |
| Account heads | `fetchAcctHeadList` | 180 s | `master:acct-head:*` |
| Staff & lookups | `fetchStaffList`, `fetchStaffLookups` | 120 s | `master:staff:*` |
| Deposit products & schemes | `fetchDepositProducts`, `fetchDepositProductSchemes`, `fetchDepositSchemeSetups` | 120 s | `master:deposit-schemes:*`, `deposits:products:*`, `deposits:product-schemes:*` |
| Loan schemes | `fetchLoanSchemeSetups` | 120 s | `master:loan-schemes:*`, `master:loan-scheme-charges:*` |
| Virtual banks catalog | `listVirtualBank("banks")` | 300 s | `master:virtual-bank:*` (`configs`/`mappings` remain `ttlMs: 0` and invalidate specifically) |

Feature GETs with high churn (`fetchMembers`, `fetchGroups`, `fetchMemberKyc`, `fetchDepositAccounts`, `fetchDepositCustomers`, `fetchTermFundingAccounts`, `fetchSavingsTransactions`, `fetchSavingsCustomers`, `fetchGroupCollection*`, `fetchOpeningCustomers`, `fetchOpeningLedgerBalances`, `fetchAcctLedgerList`) use `ttlMs: 0` (in-flight deduplication only) with per-subscriber `AbortSignal`. `fetchSavingsAccountBalance` remains uncached and non-deduped with optional `signal`.

---

## 5. BFF & Server Cancellation Improvements

- **`src/lib/api/client.ts` & `src/lib/api/bff-response.ts`**:
  - `apiClient` now rethrows `AbortError` when `signal?.aborted` is true instead of misclassifying cancelled requests as upstream network errors.
  - `toBffErrorResponse` returns HTTP `499` (Client Closed Request) when an `AbortError` escapes a route handler.
- **Forwarded `request.signal` through BFF route -> service -> `api.get`**:
  - Priority search routes:
    - `/api/deposits/accounts/customers` -> `listDepositCustomers`
    - `/api/deposits/savings-transactions/customers` -> `listSavingsCustomers`
    - `/api/opening/deposits/customers` -> `listOpeningCustomers` (+ `listOpeningDrafts`)
  - High-traffic read routes:
    - `/api/onboarding/member-360` -> `resolveMember360Id`, `getMember360`
    - `/api/onboarding/member-kyc` -> `listMemberKyc`
    - `/api/onboarding/group-management` -> `listGroups`
    - `/api/onboarding/group-member-mapping` -> `listMemberships`
    - `/api/deposits/accounts` -> `listDepositAccounts`
    - `/api/deposits/savings-transactions` -> `listSavingsTransactions`
    - `/api/master/acct-ledger` -> `listAcctLedgers`
    - `/api/master/branch` -> `listBranches`
    - `/api/master/center` -> `listCenters`
    - `/api/master/staff` -> `listStaff`
- **Upstream Limitation**: Aborting `fetch` in Node/Next.js closes the HTTP socket promptly on the frontend/BFF boundary, but it does **not** guarantee immediate termination of an already-executing PHP/Laravel controller worker or MySQL stored procedure.

---

## 6. Page & Exact Lookup Optimizations

- **`CustomerKycView.tsx`**:
  - When viewing Pending/Verified/Rejected tabs without `member_id`, the active tab's list response populates that status's badge count via `meta.total`, issuing background count probes only for the remaining 2 statuses.
  - Added `AbortController` + `isAbortError` guards to the counts effect so rapid filter changes cancel stale count requests without overwriting counts with `0`.
- **`DepositAccountForm.tsx`**:
  - Removed `form.foId` and `account?.foName` from the `fetchStaffList` effect dependencies so changing Field Officer no longer re-fetches staff lists; preserved missing-officer fallback via derived `officers` list.
  - Added `AbortController` cleanup to product, maturity instruction, and staff requests.
- **`VirtualAccountConfigForm.tsx` & `virtual-bank-client.ts`**:
  - Deferred `listVirtualBank("mappings")` until the `mapping` tab is opened (matching existing deferred branch loading).
  - Normalized IFSC lookup debounce from `400 ms` to `DEFAULT_SEARCH_DEBOUNCE_MS` (`300 ms`), forwarded `AbortSignal` to `listVirtualBank` & `fetchBranchList`, and added targeted cache invalidation on `saveMapping` and `saveConfiguration`.
- **`AcctLedgerView.tsx` & `GeneralLedgerOpening.tsx`**:
  - Standardized filter debounce to `DEFAULT_SEARCH_DEBOUNCE_MS` (`300 ms`), forwarded `AbortController` signals through `fetchAllPages`, `fetchOpeningLedgerBalances`, and category/head/ledger loaders, and reused 180 s cached `acctCategory` / `acctHead` and 600 s cached `applOptions`.
- **Bounded exact lookup differentiation**:
  - `ExactLookupOutcome` (`src/components/shared/search/types.ts`) and `AsyncSearchField.tsx` now support `status: "incomplete"`.
  - `resolveOpeningCustomerExact` and `findExactSavingsAccountResult` distinguish reaching the 5-page scan cap (`incomplete`) from confirmed `notFound`, prompting the user toward the full search picker without false negatives.

### Static Before/After Request Findings (Verified by Code Inspection & Mocked Tests)

*Note: Live Laravel backend access is unavailable in this environment; runtime wall-clock load timings cannot be measured here and are not fabricated.*

| Flow / Trigger | Before (Static Count) | After (Static / Mocked Count) | Mechanism |
| --- | --- | --- | --- |
| Customer KYC initial load / filter change | 4 requests (1 list + 3 count probes) | 3 requests (1 list + 2 count probes) | Active tab `meta.total` reused; remaining 2 count probes cancellable |
| Deposit Account Form Field Officer change | 1 `fetchStaffList` request per selection change | 0 requests | `form.foId` removed from staff fetch dependencies; 120 s staff cache on revisit |
| Virtual Account Config initial load (`configurations` tab) | 4 request chains (`banks`, `configs`, `mappings`, `applOptions(53)`) | 3 request chains initially (`mappings` deferred until `mapping` tab opened) + `banks` cached 300 s & `applOptions(53)` cached 600 s | Deferred tab fetch + TTL cache |
| Batch-prefetched + single `ApplOptions` revisits | Separate HTTP fetch per screen/panel | 0 HTTP requests within 600 s after batch/first load | `fetchApplOptionsBatch` primes single `opt_grp_id` keys via `primeDedupeCache` |
| Master-data switches (Branches/Centers/FinYear/Categories/Heads/Staff/Products) | 1 fetch per mount after 5 s (or 0 s) | 0 HTTP fetches within scoped TTL (`120 s`–`900 s`), invalidated on mutation/logout | `MASTER_CACHE_TTL` + auth-scope keys |
| Concurrent identical signalled search/list requests | N separate requests (bypassed dedupe in Phase 01) | 1 shared upstream request; independent subscriber abort | Upgraded `dedupeRequest` subscriber tracking |

---

## 7. Verification Results

- **Automated Unit Tests (`npm run test:phase02`)**: **15 / 15 passed** (`tests/phase02-request-management.test.ts`, using mocked `fetch` and in-memory `localStorage`):
  - Identical concurrent GET deduplication & defensive cloning
  - Independent per-subscriber cancellation & full-unsubscribe upstream abort + retry
  - Rejected request non-cacheability + retry recovery
  - TTL expiration
  - Tenant/user/branch/role isolation & logout cache clearing
  - Stale in-flight response rejection after invalidation
  - `primeDedupeCache` & prefix wildcard invalidation
  - `buildBffSearchParams`, `parsePaginationMeta`, `bffGet`/`bffMutate`, `BffClientError` normalization
  - Alphanumeric & leading-zero exact query matching + `resolveOpeningCustomerExact` / `findExactSavingsAccountResult` `incomplete` vs `notFound` distinction
- **TypeScript (`npm run typecheck`)**: **Passed** (0 errors).
- **Production Build (`npm run build`)**: **Passed** (`next build` Next.js 16.4.6 Turbopack compiled successfully and generated 600 static route entries).
- **ESLint (`npx eslint`)**:
  - Core Phase 02 infrastructure, lookup adapters, search components, stabilized components (`SingleChargePanel.tsx`, `SingleInterestPanel.tsx`, `ShareSubscriptionFormModal.tsx`), master/feature `*client.ts`, BFF `service.ts`, and `tests/*`: **0 errors** (2 pre-existing unused-import warnings in `savings-transaction.service.ts` and `deposit-account.service.ts`; all 5 unused `clearDedupe` warnings removed).
  - Pre-existing `react-hooks/set-state-in-effect` and `react-hooks/exhaustive-deps` lint violations remain in untouched parts of legacy page views (`CustomerKycView.tsx`, `SavingsTransactionView.tsx`, `VirtualAccountConfigForm.tsx`, `DepositAccountForm.tsx`, etc.); **no new lint errors were introduced** by Phase 02 changes.
- **Unverified Functionality**: Live end-to-end authenticated browser flows, actual Laravel payload shapes, and real-network wall-clock timings remain unverified pending backend connectivity.

---

## 8. Pending Backend Dependencies

See [PHASE_02_BACKEND_REQUIREMENTS.md](./PHASE_02_BACKEND_REQUIREMENTS.md) for full contracts covering exact member/account lookups, deposit customer `meta`, KYC aggregated status counts, `AcctLedgerList` `categ_id` filtering, and efficient master/opening balance retrieval via MySQL stored procedures.

---

## 9. Files Created & Modified in Phase 02

### Created
- `src/lib/client/cache-policy.ts`
- `src/lib/client/bff-client.ts`
- `src/lib/client/index.ts`
- `tests/ts-loader.mjs`
- `tests/phase02-request-management.test.ts`
- `docs/optimization/PHASE_02_BACKEND_REQUIREMENTS.md`
- `docs/optimization/PHASE_02_API_PERFORMANCE.md`

### Modified
- `AGENTS.md`, `package.json`
- `src/lib/client/request-dedupe.ts`, `src/lib/api/client.ts`, `src/lib/api/bff-response.ts`, `src/features/auth/utils/auth-user-storage.ts`
- `src/features/deposits/charge-posting/components/SingleChargePanel.tsx`, `src/features/deposits/interest-posting/components/SingleInterestPanel.tsx`, `src/features/onboarding/share-subscription/components/ShareSubscriptionFormModal.tsx`
- `src/components/shared/search/types.ts`, `src/components/shared/search/AsyncSearchField.tsx`
- `src/features/lookups/adapters/member-lookup.adapter.ts`, `customer-lookup.adapter.ts`, `group-lookup.adapter.ts`, `account-lookup.adapter.ts`, `src/features/lookups/components/CustomerPicker.tsx`, `src/features/lookups/index.ts`
- Master & feature clients: `appl-options-client.ts`, `organization-client.ts`, `branch-client.ts`, `center-client.ts`, `fin-year-client.ts`, `staff-client.ts`, `loan-schemes-client.ts`, `deposit-schemes-client.ts`, `acct-category-client.ts`, `acct-head-client.ts`, `acct-ledger-client.ts`, `virtual-bank-client.ts`, `member-client.ts`, `group-client.ts`, `member-kyc-client.ts`, `deposit-account-client.ts`, `savings-transaction-client.ts`, `opening-deposit-client.ts`, `opening-ledger-client.ts`
- BFF routes & backend services: `/api/deposits/accounts/customers` (`deposit-account.service.ts`), `/api/deposits/savings-transactions/customers` (`savings-transaction.service.ts`), `/api/opening/deposits/customers` (`opening-deposit.service.ts`), `/api/onboarding/member-360` (`member-360.service.ts`), `/api/onboarding/member-kyc` (`member-kyc.service.ts`), `/api/onboarding/group-management` (`group.service.ts`), `/api/onboarding/group-member-mapping` (`member-group.service.ts`), `/api/deposits/accounts`, `/api/deposits/savings-transactions`, `/api/master/acct-ledger` (`acct-ledger.service.ts`), `/api/master/branch` (`branch.service.ts`), `/api/master/center` (`center.service.ts`), `/api/master/staff` (`staff.service.ts`)
- Views: `CustomerKycView.tsx`, `DepositAccountForm.tsx`, `SavingsTransactionView.tsx`, `VirtualAccountConfigForm.tsx`, `AcctLedgerView.tsx`, `GeneralLedgerOpening.tsx`
