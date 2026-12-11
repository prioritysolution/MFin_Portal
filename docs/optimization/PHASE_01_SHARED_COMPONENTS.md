# Phase 01 — Shared Component Standardization & Performance Foundation

## 1. Summary

Phase 01 consolidated duplicate member, customer, group, account, and master lookup implementations across the MFIN Portal Next.js frontend into shared search primitives (`src/components/shared/search`), shared hooks (`src/hooks`), and domain lookup adapters/components (`src/features/lookups`).

## 2. Original Duplicate Components & Identified Problems

| Original Component / Pattern | Location | Identified Problems |
| --- | --- | --- |
| `Member360Search` | `src/features/onboarding/member-360/components/Member360Search.tsx` | Used `fetchMembers(..., { replace: true })`, triggering a shared module-level `directoryAbort` controller conflict; no component-scoped `AbortSignal`; static import of `SubscriberPickerModal`; no exact-ID lookup exception. |
| `MemberPickerModal` | `src/features/customer-kyc/components/CustomerKycPanels.tsx` | Fired an automatic empty-keyword request on open; 400 ms debounce; fixed `perPage: 10` without pagination; silently swallowed errors; no branch filtering or keyboard navigation. |
| `SubscriberPickerModal` | `src/features/onboarding/share-subscription/components/SubscriberPickerModal.tsx` | Fired an automatic empty-keyword request on open; no live debounced search; did not pass `AbortSignal` to `fetchMembers`/`fetchGroups`; custom `<table>` markup. |
| `AssignMembersModal` / `GroupMemberMappingView` | `src/features/onboarding/group-member-mapping/components/GroupMemberDialogs.tsx`, `GroupMemberMappingView.tsx` | Silent error swallowing in candidate load; no pagination beyond 50 rows; `GroupMemberMappingView` created an `AbortController` without passing `signal` to `fetchGroups`; duplicated inline branch/center fetching. |
| `DepositAccountCustomerPicker` | `src/features/deposits/savings/components/DepositAccountCustomerPicker.tsx` | Fired an automatic empty-keyword request on mount; split `<Input>` + `<Select>` UX; 350 ms/400 ms inconsistent debounces; dropdown search lacked `AbortController`; used across Savings, FD, Nominee, and Signatory steps. |
| `OpeningCustomerField` | `src/features/legacy-opening/OpeningCustomerField.tsx` | Fired an automatic empty-keyword request on modal open; modal lacked `AbortSignal`; 500 ms direct lookup looped all pages without a page cap; duplicated across 6 legacy-opening files. |
| `MemberNumberField` | `src/features/legacy-opening/MemberNumberField.tsx` | Obsolete unreferenced wrapper around `SubscriberPickerModal`. |
| `FinancialYearField` | `src/features/legacy-opening/FinancialYearField.tsx` | Feature-local financial year selector with inline fetch logic. |
| `AccountPickerModal` & `SavingsTransactionView` | `src/features/deposits/savings-transaction/components/AccountPickerModal.tsx`, `SavingsTransactionView.tsx` | Fired an automatic empty-keyword request on modal open; 350 ms/400 ms inconsistent debounces; duplicated exact-account lookup logic across callers (`SavingsTransactionView`, `SingleChargePanel`, `SingleInterestPanel`). |
| Inline branch/staff/scheme/borrower lookups | `LosApplicationsFilters.tsx`, `LosFieldVerificationFilters.tsx`, `LosApplicationFormModal.tsx`, `DepositsMemberLedgerView.tsx`, `DepositsSavingsView.tsx` | Repeated `fetchBranchList`, `fetchStaffList`, `fetchLoanSchemeSetups` boilerplate; `LosApplicationFormModal` fired unabortable empty-keyword borrower search on open with 250 ms debounce; `DepositsMemberLedgerView` and `DepositsSavingsView` used 350 ms debounce. |

## 3. Shared Infrastructure Implemented

### Hooks (`src/hooks/`)
- `useDebouncedValue.ts` (`DEFAULT_SEARCH_DEBOUNCE_MS = 300`, `useDebouncedValue`)
- `useAbortableRequest.ts` (`useAbortableRequest`, `isAbortError`, `AbortableRunHandle`)
- Exported via `src/hooks/index.ts`

### Shared Search UI (`src/components/shared/search/`)
- `types.ts`: `SearchResultItem`, `SearchPageResult`, `ExactLookupOutcome`, `SearchFilterDef`, `defaultIsExactLookupQuery`, `meetsSearchThreshold`
- `SearchResultList.tsx`: Accessible `role="listbox"` / `role="option"` list with keyboard active state, loading skeletons, error + retry button, `EmptyState`, `Badge` status indicators, and disabled-reason display.
- `AsyncSearchField.tsx`: Standardized `FormField`-wrapped search input supporting 300 ms debounce, min 2 characters with valid exact-ID exception (`/^#?\d+$/`), component-scoped `AbortController`, stale-response protection, keyboard navigation (`ArrowDown`, `ArrowUp`, `Home`, `End`, `Enter`, `Escape`), clear selection, exact lookup, and optional modal trigger.
- `SearchPickerModal.tsx`: Standardized `Modal`-based advanced picker with lazy-safe mounting, server-side pagination, filter bar (`SelectField`), single and multiple selection (`Checkbox`), `excludeIds`, 300 ms debounced search, `AbortSignal`, and no automatic empty-keyword fetch on open unless explicitly configured (`autoLoadOnOpen`).
- Re-exported from `src/components/shared/index.ts`.

### Domain Lookups (`src/features/lookups/`)
- `types/lookup.types.ts`
- `adapters/`:
  - `member-lookup.adapter.ts`: `searchMembersPage`, `exactLookupMember`, `memberToSearchItem`, `memberCodeLabel`
  - `customer-lookup.adapter.ts`: `searchSubscribersPage`, `searchDepositCustomersPage`, `resolveDepositCustomerExact`, `searchOpeningCustomersPage`, `resolveOpeningCustomerExact`
  - `group-lookup.adapter.ts`: `searchGroupsPage`, `exactLookupGroup`, `groupToSearchItem`
  - `account-lookup.adapter.ts`: `findExactSavingsAccountMatches`, `matchesSavingsAccountDirectly`, `searchDepositAccountsPage`, `depositAccountToSearchItem`
- `hooks/useLookupOptions.ts`: `useBranchOptions`, `useCenterOptions`, `useStaffOptions`, `useFinYearOptions`, `useDepositProductOptions`, `useLoanSchemeOptions`
- `components/`:
  - `MemberSearch.tsx` (`MemberSearch`, `MemberPickerModal`)
  - `CustomerPicker.tsx` (`SubscriberPickerModal`, `DepositCustomerField`, `OpeningCustomerSearchField`)
  - `GroupSearch.tsx` (`GroupSearch`, `GroupPickerModal`)
  - `AccountSearch.tsx` (`SavingsAccountPickerModal`)
  - `BranchSelector.tsx` (`BranchSelector`)
  - `CenterSelector.tsx` (`CenterSelector`)
  - `StaffSelector.tsx` (`StaffSelector`)
  - `FinancialYearSelector.tsx` (`FinancialYearSelector`, `findFinYearForDate`)
  - `SchemeProductSelector.tsx` (`DepositProductSelector`, `LoanSchemeSelector`)

## 4. Client Service & API Request Optimizations

- **`src/features/onboarding/member-registration/services/member-client.ts`**: Removed the module-level `directoryAbort` singleton so concurrent `fetchMembers` callers cannot cancel each other's requests. Signalled requests pass their component-scoped `AbortSignal` and bypass shared in-flight dedupe so aborting one instance does not abort another.
- **`group-client.ts`, `branch-client.ts`, `center-client.ts`, `staff-client.ts`, `fin-year-client.ts`, `los-client.ts`, `savings-transaction-client.ts`**: Added `AbortSignal` forwarding (bypassing `dedupeRequest` when a caller supplies `signal`) and `cache: "no-store"` on `fetchSavingsCustomers`.
- **Eliminated unnecessary initial requests**:
  - `CustomerKyc` (`MemberPickerModal`), `ShareSubscription` (`SubscriberPickerModal`), `Savings & FD Account Opening` (`DepositCustomerField`), `Legacy Opening` (`OpeningCustomerSearchField`), `Savings Transaction` / `Charge Posting` / `Interest Posting` (`SavingsAccountPickerModal`), and `LosApplicationFormModal` borrower lookup no longer fire empty-keyword queries on mount or modal open.
- **Lazy modal loading**: `MemberSearch`, `GroupSearch`, `DepositCustomerField`, `OpeningCustomerSearchField`, `CustomerKycView`, `ShareSubscriptionFormModal`, `SingleChargePanel`, `SingleInterestPanel`, and `SavingsTransactionView` dynamically load picker modals on demand.
- **Standardized debounce & threshold**: Unified keyword search debounce to `300 ms` (`DEFAULT_SEARCH_DEBOUNCE_MS`) and minimum 2-character threshold with exact numeric ID exception (`/^#?\d+$/`).
- **Bounded exact lookup**: `resolveOpeningCustomerExact` and `findExactSavingsAccountMatches` cap multi-page scans at 5 pages (`MAX_EXACT_LOOKUP_PAGES = 5` / `MAX_EXACT_ACCOUNT_PAGES = 5`).

## 5. Modules Migrated & Obsolete Components Removed

### Migrated Modules
1. **Member 360 Enquiry**: `src/features/onboarding/member-360/components/Member360Search.tsx`
2. **Customer KYC**: `src/features/customer-kyc/components/CustomerKycPanels.tsx`, `CustomerKycView.tsx`
3. **Share Subscription**: `src/features/onboarding/share-subscription/components/ShareSubscriptionFormModal.tsx`
4. **Group Member Mapping**: `src/features/onboarding/group-member-mapping/components/GroupMemberDialogs.tsx`, `GroupMemberMappingView.tsx`
5. **Savings Account Opening & FD Account Opening**: `src/features/deposits/savings/components/DepositAccountForm.tsx`, `DepositAccountNomineeStep.tsx`, `DepositAccountSignatoryStep.tsx`
6. **Legacy Opening Balance**: `src/features/legacy-opening/OpeningView.tsx`, `OtherAccountOpenings.tsx`, `ShareAccountOpening.tsx`, `TermDepositOpening.tsx`, `GeneralFundOpening.tsx`, `ThriftFundOpening.tsx`
7. **Savings Deposit & Withdrawal (and Charge/Interest Single Account Pickers)**: `src/features/deposits/savings-transaction/components/SavingsTransactionView.tsx`, `src/features/deposits/charge-posting/components/SingleChargePanel.tsx`, `src/features/deposits/interest-posting/components/SingleInterestPanel.tsx`
8. **Remaining Lookup & Filter Consumers**: `src/features/deposits/components/DepositsMemberLedgerView.tsx`, `DepositsSavingsView.tsx`, `src/features/deposits/specimen-update/components/SpecimenUpdateView.tsx`, `src/features/los/components/LosApplicationFormModal.tsx`, `LosApplicationsFilters.tsx`, `LosFieldVerificationFilters.tsx`

### Obsolete Components Removed (Zero Remaining References Verified)
- `src/features/onboarding/share-subscription/components/SubscriberPickerModal.tsx`
- `src/features/deposits/savings/components/DepositAccountCustomerPicker.tsx`
- `src/features/legacy-opening/MemberNumberField.tsx`
- `src/features/legacy-opening/OpeningCustomerField.tsx`
- `src/features/legacy-opening/FinancialYearField.tsx`
- `src/features/deposits/savings-transaction/components/AccountPickerModal.tsx`

### Supporting Updates
- `src/components/ui/Checkbox.tsx`: Added optional `"aria-label"` prop and conditional label rendering for icon/table/list checkboxes.
- `messages/en.json`, `messages/bn.json`, `messages/hi.json`, `messages/or.json`: Added shared `ui.search*` translation keys across all 4 locales.
- `AGENTS.md`: Added shared search, lookup, and hook reuse enforcement.

## 6. Verification Results

| Check | Scope | Result |
| --- | --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Entire repository after all edits | Passed (exit code 0) |
| `npm run build` (`next build`) | Full Next.js 16.4.6 Turbopack production build | Passed (exit code 0; compiled in 15.0 s, TypeScript in 19.2 s, 600 static pages generated) |
| Targeted `npx eslint` | All 24 new files (`src/hooks/*`, `src/components/shared/search/*`, `src/features/lookups/*`) + `Member360Search.tsx`, `member-client.ts`, `SpecimenUpdateView.tsx`, `LosApplicationsFilters.tsx`, `LosFieldVerificationFilters.tsx` | Passed (0 errors, 0 warnings) |
| Targeted `npx eslint` (legacy migrated files) | `SingleChargePanel.tsx`, `SingleInterestPanel.tsx`, `ShareSubscriptionFormModal.tsx` | 4 pre-existing `react-hooks/set-state-in-effect` errors in untouched modal-reset/panel-clear effects |
| Mocked unit check (`node -e` against compiled TS) | `meetsSearchThreshold`, concurrent `fetchMembers` with `{ replace: true }` + separate `AbortSignal`s, `AbortController` cancellation, `exactLookupMember` match & `excludeIds` | Passed (`ALL_CHECKS_PASSED`) |

## 7. Pending Backend Dependencies & Unverified Runtime Scope

- **Pending Backend Dependencies**:
  - `listDepositCustomers` (`/api/deposits/accounts/customers`) currently returns a flat `DepositCustomer[]` array without pagination `meta.total` / `meta.last_page`, so `searchDepositCustomersPage` infers `hasMore` from `items.length === perPage`.
  - BFF handlers `/api/deposits/accounts/customers`, `/api/deposits/savings-transactions/customers`, and `/api/opening/deposits/customers` do not forward `request.signal` to their backend service calls; browser cancellation stops client processing and state updates, while upstream PHP requests finish server-side.
  - Exact member-number lookup by `refCode` relies on backend `keyword` filtering returning exact matches within the first page (`per_page=20` / `50`); a dedicated `exact=1` or `ref_code=` backend filter would eliminate multi-page fallback scans in `resolveOpeningCustomerExact` and `findExactSavingsAccountMatches`.
- **Unverified Runtime Functionality**:
  - Live browser interaction, visual light/dark theme inspection, responsive layout verification, keyboard navigation in live DOM, and end-to-end authenticated Laravel API calls were not run in this environment (no live backend session or automated browser suite executed).
