# Phase 03 — Critical Slow-Loading Page Optimization & Component Refactoring

## 1. Summary

Phase 03 targeted the largest and most request-heavy pages in the MFIN Portal Next.js (`16.4.6` / Turbopack) frontend—Opening Balance (`/opening`), Savings & FD Account Opening (`DepositAccountForm`), Savings Deposit & Withdrawal (`SavingsTransactionView`), and Customer KYC (`CustomerKycView`)—reusing Phase 01 shared search/lookup primitives (`src/components/shared/search/`, `src/features/lookups/`, `src/hooks/`) and Phase 02 request deduplication, master-data caching, and `AbortSignal` infrastructure (`src/lib/client/`).

Live Laravel backend and authenticated browser sessions were not available during this workspace pass; therefore, all runtime timings remain unverified against a live database/browser, and request/component metrics below are separated into **static / source analysis** and **isolated automated Node tests**.

---

## 2. Original Page-Level Problems

1. **Opening Balance (`src/features/legacy-opening/OpeningView.tsx`, `GeneralLedgerOpening.tsx`, `TermDepositOpening.tsx`, `OtherAccountOpenings.tsx`)**
   - `OpeningView.tsx` statically imported and simultaneously mounted all 6 heavy opening tabs (`TermDepositOpening`, `ShareAccountOpening`, `GeneralFundOpening`, `ThriftFundOpening`, `LoanAccountOpening`, `GeneralLedgerOpening`), triggering eager bundle evaluation on initial `/opening` navigation.
   - Switching tabs caused `GeneralLedgerOpening` (`visible` toggle effect) to re-fetch ledgers/balances and run `setRows(...)`, overwriting unsaved edited opening balances.
   - `OpeningView.tsx` eagerly called `fetchApplOptionsBatch([OPT_CUST_TYPE, OPT_OP_MODE])` and `fetchDepositProductSchemes(SAVINGS_DEPOSIT_TYPE)` even when a non-savings tab was restored from `sessionStorage`.
   - `OtherAccountOpenings.tsx` statically bundled `LoanFinalizeModal` and lacked `AbortController` guards on scheme/option fetches.
   - Pre-existing `react-hooks/set-state-in-effect` and `react-hooks/preserve-manual-memoization` ESLint violations existed in `OpeningView.tsx`, `OtherAccountOpenings.tsx`, and `TermDepositOpening.tsx`.

2. **Savings & FD Account Opening (`src/features/deposits/savings/components/DepositAccountForm.tsx`, baseline `113,061 B` / ~2,053 lines)**
   - Single monolithic component combining product/scheme lookup effects, FD slab lookup & debounced quote calculation, SB credit/funding account searches, member nominee lookups, nominee/signatory/step forms, review summary assembly, and submission payload serialization.
   - Nominee master lookups (`fetchMemberNominees`) ran on mount/customer select even when Step 6 (Nominees) had not been visited.
   - FD slab (`fetchDepositSchemeSlabs`), member nominee, and signatory clients lacked `AbortSignal` forwarding and master slab TTL caching (`120 s`).
   - Closed modal instances (`layout="modal"` with `open=false`) still mounted heavy hook/DOM state unnecessarily.
   - Every keystroke re-computed review `summarySections` even when Step 8 was not active.

3. **Savings Deposit & Withdrawal (`src/features/deposits/savings-transaction/components/SavingsTransactionView.tsx`, baseline `53,944 B` / 1,440 lines)**
   - Statically imported `SavingsGroupCollectionPanel` (`22.3 KB`), `SavingsGroupBatchModal` (`15.0 KB`), and mounted the group entry panel on Individual tab renders.
   - History `DataTable`, filter controls, account summary, and typed transaction inputs shared the same component state, re-rendering filters and large transaction tables on every keystroke in `amount`, `narration`, `remarks`, or `utrNo`.
   - `fetchSavingsTransactions` and `fetchGroupCollectionBatches` used `cancelled` flags without passing `AbortController` signals, and `useSavingsAccountBalance` reset state synchronously inside `useEffect`.
   - Account exact-search effect in `SavingsTransactionView` checked `/^#?\d+$/` locally instead of `meetsSearchThreshold` (inconsistent with Phase 02 alphanumeric/leading-zero rules).

4. **Customer KYC (`src/features/customer-kyc/components/CustomerKycView.tsx`, baseline `44,184 B` / 964 lines)**
   - Statically bundled `CaptureDocumentsModal`, `EditDocumentModal`, and `RequiredKycSettings`, and embedded `DocumentCard` and `ReviewDialog` (`165+` lines with zoom/rotation/PDF iframe/keyboard shortcuts) directly inside `CustomerKycView.tsx`.
   - Eagerly called `fetchApplOptions(33)` on directory page load even when no `doc_type_cd` filter was active and no upload/edit/member-detail modal was open.
   - Summary card state had no independent `countsLoading` state separated from directory `listLoading`, and `fetchBranchList` lacked an `AbortSignal`.

---

## 3. Page-Loading Architecture & Refactored Structure

### 3.1 Opening Balance (`/opening`)
- **Dynamic tab loading (`OpeningView.tsx`)**: All 6 tab modules loaded on demand via `next/dynamic(..., { loading: OpeningTabFallback, ssr: false })`. `OtherAccountOpenings.tsx` dynamically imports `LoanFinalizeModal`.
- **Visit-once retention (`visitedTabs`)**: Inactive tabs are not mounted before first visit (preventing hidden-tab JS evaluation and initial API fetches). Once visited, tabs stay mounted under `hidden` so unsaved draft edits, financial year, branch, and ledger selections remain intact across tab switches.
- **Draft preservation (`GeneralLedgerOpening.tsx`, `general-ledger-opening.utils.ts`)**: Added `loadedBranchesRef` and `loadedScopeRef` (`${yearId}:${branchId}:${reloadKey}`) so toggling `visible` off and back on no longer re-fetches or overwrites edited ledger rows. Full-dataset paise-exact `computeTrialBalanceSummary` and `isRowDirty` helpers extracted to `general-ledger-opening.utils.ts` (preserving complete trial balance totals across all paginated rows without silent truncation).
- **Tab-gated SB master fetches**: `fetchApplOptionsBatch([OPT_CUST_TYPE, OPT_OP_MODE])` and `fetchDepositProductSchemes(SAVINGS_DEPOSIT_TYPE)` run only when `tabRestored && mountedTabs.sb` with `AbortController` cleanup.
- **ESLint fixes**: Resolved all 6 pre-existing `react-hooks/set-state-in-effect` and `react-hooks/preserve-manual-memoization` errors in `OpeningView.tsx`, `OtherAccountOpenings.tsx`, and `TermDepositOpening.tsx`.

### 3.2 Savings & FD Account Opening (`DepositAccountForm.tsx` -> `69,747 B`, `-38.3%`)
- Extracted:
  - `src/features/deposits/savings/utils/deposit-account-payload.ts` (`Step`, `FormState`, `emptyState`, `stateFromAccount`, `stepForField`, `buildDepositSubmissionPayload`).
  - `src/features/deposits/savings/hooks/useDepositAccountLookups.ts` (keyed state, `AbortController` cleanup, `nomineeSectionActive`-gated `fetchMemberNominees`).
  - `src/features/deposits/savings/hooks/useDepositSchemeDetails.ts` (keyed state, `AbortController` cleanup, FD slab fetches gated on `isTerm`, `300 ms` debounced FD quote calculation, SB credit & funding account lookups).
  - `src/features/deposits/savings/components/DepositAccountBasicSteps.tsx` (steps 1–3 & 5 UI panels + shared `DepositAccountFormSection`).
  - `src/features/deposits/savings/components/DepositAccountSavingsStep.tsx` (SB step 4 UI panel).
  - Dynamically loaded `DepositAccountTermDetails` (`ssr: false`) for Term Deposit step 4.
- Service/cache improvements:
  - `fetchDepositSchemeSlabs` (`src/features/master/deposit-interest/services/deposit-interest-client.ts`) now forwards `signal`, caches with `ttlMs: 120_000` (`scope: "master"`, `clone: true`), and invalidates `master:deposit-interest-slabs:*` on slab save/status toggle.
  - Added optional `signal?: AbortSignal` forwarding to `fetchDepositNominees`, `fetchDepositSignatories`, and `fetchMemberNominees`.
- Rendering improvements: Guarded closed modal rendering (`layout === "page" || open`) and skipped `summarySections` computation unless Review step (`show(8)`) is visible.

### 3.3 Savings Deposit & Withdrawal (`SavingsTransactionView.tsx`: `53,944 B` -> `13,445 B`, `-75.1%`)
- Extracted:
  - `src/features/deposits/savings-transaction/utils/savings-transaction-rules.ts` (`moneyAmount`, `cents`, `formatAccountLabel`, `validateSavingsTransactionFields`).
  - `src/features/deposits/savings-transaction/hooks/useSavingsAccountBalance.ts` (keyed by `accountId` so switching accounts never displays the prior account's balance, `AbortController` cleanup, zero persistent caching, `postVouchers` + authoritative re-fetch).
  - `src/features/deposits/savings-transaction/hooks/useSavingsAccountSelection.ts` (`meetsSearchThreshold(trimmed, 2)` alphanumeric exact lookup preserving `"incomplete"` outcome, `AbortController` on exact lookup, staff fetch, and `initialAccountId` scope resolution).
  - `src/features/deposits/savings-transaction/hooks/useSavingsTransactionList.ts` (`AbortController` for `fetchSavingsTransactions` and `fetchGroupCollectionBatches`, `300 ms` filter debounce, tab-switch reset).
  - `src/features/deposits/savings-transaction/components/SavingsAccountDetails.tsx` (`React.memo`).
  - `src/features/deposits/savings-transaction/components/SavingsTransactionForm.tsx` (`React.memo`; isolates typed entry fields & double-submit `submittingRef` guard from history table rendering).
  - `src/features/deposits/savings-transaction/components/SavingsTransactionFilters.tsx` & `SavingsTransactionHistory.tsx` (`React.memo`).
  - Updated `SavingsCollectionGroupSelect.tsx` with `AbortController` signal forwarding and async-safe state updates.
- Dynamically loaded `AccountPickerModal`, `SavingsTransactionPrintReport`, `SavingsGroupCollectionPanel`, and `SavingsGroupBatchModal` (`next/dynamic`, `ssr: false`), mounting `SavingsGroupCollectionPanel` only after first visit to `?tab=group` (retained once visited so unsaved group allocations are preserved).

### 3.4 Customer KYC (`CustomerKycView.tsx`: `44,184 B` -> `17,664 B`, `-60.0%`)
- Extracted:
  - `src/features/customer-kyc/utils/customer-kyc-utils.ts` (`parseDateValue`, `tabStatus`, `daysUntil`, `isRowMemberLocked`, `canVerifyKycDocument`, `mergeKycCounts`).
  - `src/features/customer-kyc/hooks/useCustomerKycData.ts` (independent directory list & status summary count requests preserving Phase 02's 3-request count optimization, separate `listLoading` and `countsLoading`, `AbortController` cancellation on branches, doc types, member header, list, and counts).
  - `src/features/customer-kyc/components/CustomerKycSummaryCards.tsx`, `CustomerKycFilters.tsx`, `CustomerKycTable.tsx`, `CustomerKycMemberView.tsx`, and `CustomerKycReviewDialog.tsx`.
- Lazy-loaded `CaptureDocumentsModal`, `EditDocumentModal`, `CustomerKycReviewDialog`, `RequiredKycSettings` (member detail view), and `MemberPickerModal` via `next/dynamic(..., { ssr: false })`.
- Deferred `fetchApplOptions(33)` until `doc_type_cd` filter is active, the user opens/focuses the Document Type filter, enters `member_id` detail mode, or opens Capture/Edit document modals.

---

## 4. Before/After Static Request & Module Metrics

| Page / Component | Metric | Before Phase 03 | After Phase 03 | Evidence Basis |
| --- | --- | --- | --- | --- |
| `/opening` (`OpeningView`) | Initial eager tab modules | 6 heavy tabs statically bundled & mounted | 0 heavy inactive tabs mounted; active tab loaded via `next/dynamic` | Static inspection |
| `/opening` (`OpeningView` non-SB tab) | Eager SB option/scheme requests on non-SB tab | Fired `fetchApplOptionsBatch([34,9])` + `fetchDepositProductSchemes(1)` regardless of active tab | Gated behind `mountedTabs.sb`; 0 SB fetches until Savings tab selected | Static inspection |
| `/opening` (`GeneralLedgerOpening`) | Re-fetch on returning to GL tab | Full re-fetch & wiped unsaved edits on every `visible=true` transition | 0 redundant re-fetches for same `year:branch:reloadKey`; unsaved rows preserved | Static inspection |
| `DepositAccountForm` | Source module size | `113,061 B` | `69,747 B` (`-38.3%`) + 5 focused step/hook/util modules + lazy `DepositAccountTermDetails` | File size check |
| `DepositAccountForm` (SB / early step) | Unneeded nominee & slab fetches | Nominee fetch ran before Step 6; FD slabs lacked TTL cache & `AbortSignal` | Nominees gated on Step 6 active; FD slabs gated on `isTerm`, aborted cleanly, cached `120 s` | Static + TS build |
| `SavingsTransactionView` | Coordinator source size | `53,944 B` | `13,445 B` (`-75.1%`) coordinator; form input state isolated in `SavingsTransactionForm` | File size check |
| `SavingsTransactionView` (Individual tab) | Eager Group panel bundle/mount | `SavingsGroupCollectionPanel` (`22.3 KB`) & batch modal (`15.0 KB`) statically bundled; panel mounted hidden | Dynamically imported (`ssr: false`); mounted only after `?tab=group` visited | Static inspection |
| `CustomerKycView` (Directory default) | Coordinator source size & initial lookup fetches | `44,184 B`; 5 initial requests (`list + 2 counts + branches + appl-options(33)`) | `17,664 B` (`-60.0%`); 4 initial requests (`list + 2 counts + branches`, doc types deferred until filter focus/use or modal open; 3 when branch-bound) | File size & code inspection |
| `CustomerKycView` modals/review viewer | Eager bundle inclusion | `CaptureDocumentsModal`, `EditDocumentModal`, `RequiredKycSettings`, `ReviewDialog` eagerly bundled | All loaded dynamically on demand (`next/dynamic`, `ssr: false`) | Static inspection |

*Live browser cold/warm navigation timings, network byte payloads, and React Profiler render-count captures remain unmeasured because no live Laravel backend or authenticated browser session was available.*

---

## 5. Verification Results (Executed After Final Edits)

| Check | Command | Result | Scope / Notes |
| --- | --- | --- | --- |
| Phase 02 regression suite | `npm run test:phase02` | **PASS** (15/15 tests, 3 suites, `571.6 ms`, exit `0`) | Verified in-memory dedupe, independent subscriber cancellation, TTL expiry, cache invalidation/isolation, alphanumeric & bounded exact lookups. |
| Phase 03 regression & characterization suite | `npm run test:phase03` | **PASS** (10/10 tests, 5 suites, `484.5 ms`, exit `0`) | Verified `BigInt` FD/RD/Daily maturity calculations & leap years, `termIssues`, `toCreateInput`/`toEditInput`, GL `computeTrialBalanceSummary` & `isRowDirty`, `DepositAccount` step mapping & payload builder, Savings Transaction rules (`balance.accountId` mismatch rejection, `maxPartialWithdrawal`, UTR validation), and Customer KYC `mergeKycCounts` & `canVerifyKycDocument`. |
| TypeScript check | `npm run typecheck` | **PASS** (`tsc --noEmit`, exit `0`) | Full repository typecheck across app and tests. |
| Targeted ESLint | `npx eslint <33 modified/created Phase 03 files>` | **PASS** (0 errors, 0 warnings, exit `0`) | Verified all 33 created/modified files including resolution of prior React Hooks compiler errors in touched files. |
| Production build | `npm run build` | **PASS** (`Next.js 16.4.6` Turbopack compiled in `13.7 s`, TypeScript in `11.5 s`, `600/600` static pages generated, exit `0`) | Full production build succeeded. |

---

## 6. Financial Behavior Safeguards Preserved

- Exact `BigInt` paise rounding in `estimateMaturityAmount` (`term-deposit.form.ts`) and paise integer trial balance totals across complete GL ledger datasets (`computeTrialBalanceSummary`).
- Complete opening ledger rows retained in memory for accurate trial balance and save/delete operations (no silent truncation).
- Deposit account eligibility rules (`ageOn`, `isSpecialAllowed`, `isOpModeAllowed`, `jointVisibility`, `holderPreview`) and create/edit submission payloads (`toTermInput`, `toCreateInput`, `toEditInput`, `buildDepositSubmissionPayload`).
- Authoritative uncached balance fetch in `useSavingsAccountBalance` (`ttlMs: 0`) keyed by `accountId` with stale `balance.accountId !== selected.accountId` rejection, `maxPartialWithdrawal` vs full `availableBalance` rule, UTR validation, and `submittingRef` double-submit guard.
- KYC maker-checker verification enforcement (`createdBy !== ownUserId`, inactive/expired/member-locked guards) and non-cached sensitive KYC records/images.

---

## 7. Backend Dependencies & Unverified Runtime Functionality

- **Remaining backend dependencies** (unchanged from [PHASE_02_BACKEND_REQUIREMENTS.md](PHASE_02_BACKEND_REQUIREMENTS.md)):
  1. Single-request exact member/reference lookup (`exact_code` / `match_mode=exact` on `GET /api/MemberList`, `GET /api/OpeningDepositCustomerList`).
  2. Single-request exact account lookup (`exact_account_no` / `match_mode=exact` on `GET /api/SavingsCustomerList`, `GET /api/DepositAccountList`).
  3. Deposit customer pagination metadata alignment across `MemberList` and `GroupList`.
  4. Single aggregated KYC status summary response for Pending / Verified / Rejected counts (reducing Customer KYC summary probes from 3 requests to 1).
  5. Account ledger category-ID filtering on `GET /api/AcctLedgerList`.
  6. Server-side pagination / category filtering for Opening Balance GL setup to remove multi-page catalog scans (`fetchAllPages`).
- **Remaining lint issues**: Global `npm run lint` across unrelated untouched features was not executed as part of targeted Phase 03 verification; all 33 Phase 03 created/modified files passed `npx eslint` with 0 errors and 0 warnings.
- **Unverified runtime flows (no live backend / authenticated browser session in environment)**:
  - Live `/opening` multi-tab create/edit/finalize/delete flows against Laravel & MySQL.
  - Live `/deposits/savings/new`, `/deposits/fd/new`, and edit workflows with live scheme/slab/quote/SB debit responses.
  - Live `/deposits/savings-Deposits`, `/deposits/savings-withdrawal`, group collection batch posting, voucher posting, and receipt print preview.
  - Live `/onboarding/customer-kyc` document upload, image/PDF preview, approve/reject/reopen workflows, and cross-locale/light-dark visual verification.

---

## 8. File Inventory

### Modified Files
- `AGENTS.md` (concise Phase 03 page-loading guidance added)
- `package.json` (`test:phase03` script added)
- `tests/phase03-page-optimization.test.ts` (Phase 03 financial & page-optimization suite, 10 tests)
- `src/features/legacy-opening/OpeningView.tsx`
- `src/features/legacy-opening/GeneralLedgerOpening.tsx`
- `src/features/legacy-opening/TermDepositOpening.tsx`
- `src/features/legacy-opening/OtherAccountOpenings.tsx`
- `src/features/master/deposit-interest/services/deposit-interest-client.ts`
- `src/features/deposits/savings/services/deposit-account-client.ts`
- `src/features/onboarding/member-registration/services/member-client.ts`
- `src/features/deposits/savings/components/DepositAccountForm.tsx`
- `src/features/deposits/savings-transaction/components/SavingsCollectionGroupSelect.tsx`
- `src/features/deposits/savings-transaction/components/SavingsTransactionView.tsx`
- `src/features/customer-kyc/components/CustomerKycView.tsx`

### Created Files
- `src/features/legacy-opening/general-ledger-opening.utils.ts`
- `src/features/deposits/savings/utils/deposit-account-payload.ts`
- `src/features/deposits/savings/hooks/useDepositAccountLookups.ts`
- `src/features/deposits/savings/hooks/useDepositSchemeDetails.ts`
- `src/features/deposits/savings/components/DepositAccountBasicSteps.tsx`
- `src/features/deposits/savings/components/DepositAccountSavingsStep.tsx`
- `src/features/deposits/savings-transaction/utils/savings-transaction-rules.ts`
- `src/features/deposits/savings-transaction/hooks/useSavingsAccountBalance.ts`
- `src/features/deposits/savings-transaction/hooks/useSavingsAccountSelection.ts`
- `src/features/deposits/savings-transaction/hooks/useSavingsTransactionList.ts`
- `src/features/deposits/savings-transaction/components/SavingsAccountDetails.tsx`
- `src/features/deposits/savings-transaction/components/SavingsTransactionForm.tsx`
- `src/features/deposits/savings-transaction/components/SavingsTransactionFilters.tsx`
- `src/features/deposits/savings-transaction/components/SavingsTransactionHistory.tsx`
- `src/features/customer-kyc/utils/customer-kyc-utils.ts`
- `src/features/customer-kyc/hooks/useCustomerKycData.ts`
- `src/features/customer-kyc/components/CustomerKycSummaryCards.tsx`
- `src/features/customer-kyc/components/CustomerKycFilters.tsx`
- `src/features/customer-kyc/components/CustomerKycTable.tsx`
- `src/features/customer-kyc/components/CustomerKycMemberView.tsx`
- `src/features/customer-kyc/components/CustomerKycReviewDialog.tsx`
- `docs/optimization/PHASE_03_CRITICAL_PAGE_OPTIMIZATION.md`
