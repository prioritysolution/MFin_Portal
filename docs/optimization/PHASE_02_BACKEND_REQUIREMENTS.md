# Phase 02 — Backend Requirements & API Dependencies

## Phase 04 status update

Phase 04B: A server-only tenant/backend capability guard and guarded KYC aggregate path have been added. KYC source integration is provisional; deployment and live integration remain unverified. The remaining exact lookup, GL workspace, ledger category and master summary integrations remain pending. Customer pagination remains source-integrated and mocked, with live verification pending.

The supplied report says the backend implemented exact member/group and account lookups, customer pagination, KYC counts, category filtering, master summaries, and the GL workspace. This is **Backend implemented (reported, unverified)**, not live integration evidence. Customer pagination is **Frontend integrated** for deposit customer pickers and covered by mocked tests; live integration remains **Pending**. Exact lookups, KYC counts, category filtering and master summaries are **Pending** frontend integration. GL workspace integration is **Blocked** pending a verified response and summary reconciliation contract. See [Phase 04](PHASE_04_BACKEND_INTEGRATION.md) and [contract alignment](API_CONTRACT_ALIGNMENT.md).

This document specifies backend (Laravel + MySQL) changes required to unblock single-request exact lookups, eliminate client/BFF multi-page scan loops, and preserve accurate counts without transferring entire catalogs.

All database-side query and aggregation logic **must be implemented inside MySQL stored procedures** (reusing or extending existing procedures where appropriate). **No inline SQL** may be added in Laravel controllers or services. Stored procedure names are intentionally omitted pending inspection of the Laravel/MySQL repository.

---

## 1. Exact Member-Number / Reference-Code Lookup (`GET /api/MemberList` & `GET /api/OpeningDepositCustomerList`)

- **Existing Endpoints**:
  - `GET /api/MemberList` (via `member-registration`, `member-360`, and `/api/deposits/accounts/customers`)
  - `GET /api/OpeningDepositCustomerList` (via `/api/opening/deposits/customers`)
- **Current Request Parameters**: `page`, `per_page`, `member_id`, `keyword`, `branch_id`, `center_id`, `group_id`, `fo_id`, `gender_cd`, `status_cd` (and `cust_type_cd`, `keyword`, `branch_id`, `page`, `per_page` on `/api/OpeningDepositCustomerList`).
- **Current Response Structure**: `{ success: true, data: [...], meta: { total, page, per_page, last_page, has_more } }`.
- **Identified Performance Problem**:
  - `keyword` performs substring matching across member names, codes, and mobile numbers.
  - Because alphanumeric and leading-zero member/reference codes (e.g., `0042`, `MEM-001`) can match multiple substring rows across pages, the frontend bounded exact resolver (`resolveOpeningCustomerExact`, `resolveDepositCustomerExact`, `exactLookupMember`, `resolveMember360Id`) may have to scan up to 5 pages (`per_page=20` or `50`) and still return `status: "incomplete"` if more than 5 pages match.
- **Proposed Backward-Compatible Request Parameters**:
  - Add optional `exact_code` (string) and/or `match_mode=exact` on `GET /api/MemberList` and `GET /api/OpeningDepositCustomerList`.
  - Do **not** cast `exact_code` or `member_code` to integer so leading zeros (`"0042"`) and alphanumeric tokens (`"MEM-001"`) are preserved verbatim.
- **Proposed Response Structure**: Keep the existing `{ success, data, meta }` envelope unchanged so existing paginated callers continue working.
- **Required Filtering & Pagination Behavior**: Match exact trimmed `member_code` or `ref_code` (case-insensitive collation or normalized equality) inside the underlying stored procedure before pagination.
- **Expected Request-Count Improvement**: Reduces exact lookup from 1–5 sequential paged requests to **1 request** and removes `"incomplete"` ambiguity.
- **Authorization & Branch Restrictions**: Preserve caller org/tenant scoping and branch filtering (`branch_id` restriction for non–head-office/non-admin users) before returning exact matches.
- **Required Regression Tests**: Leading-zero codes (`"0042"` vs `"42"`), alphanumeric codes (`"MEM-001"`), cross-branch isolation (returns empty outside permitted branch), and default substring `keyword` behavior unchanged when `exact_code` / `match_mode` is omitted.

---

## 2. Exact Account-Number / Application-Number Lookup (`GET /api/SavingsCustomerList` & `GET /api/DepositAccountList`)

- **Existing Endpoints**:
  - `GET /api/SavingsCustomerList` (via `/api/deposits/savings-transactions/customers`)
  - `GET /api/DepositAccountList` (via `/api/deposits/accounts`)
- **Current Request Parameters**: `page`, `per_page`, `keyword`, `cust_type_cd`, `deposit_type_cd`, `branch_id` (`SavingsCustomerList`); `page`, `per_page`, `account_id`, `branch_id`, `fo_id`, `prod_type_cd`, `scheme_id`, `deposit_type_cd`, `cust_type_cd`, `member_id`, `group_id`, `op_mode_cd`, `status_cd`, `is_closed`, `from_date`, `to_date`, `keyword` (`DepositAccountList`).
- **Current Response Structure**: `{ success: true, data: [...], meta: { total, page, per_page, last_page, ... } }`.
- **Identified Performance Problem**:
  - `findExactSavingsAccountResult` (used by `SavingsTransactionView`, `SingleChargePanel`, `SingleInterestPanel`) currently scans up to 5 pages of `GET /api/SavingsCustomerList` when `keyword` substring-matches many accounts (for instance, short numeric suffixes or branch prefixes).
  - Entering an incomplete partial prefix hits the 5-page cap without confirming whether an exact `full_account_no` or `appl_no` exists.
- **Proposed Backward-Compatible Request Parameters**:
  - Support optional `exact_account_no` (string) / `match_mode=exact` filtering against `full_account_no` and `appl_no` (preserving leading zeros).
- **Proposed Response Structure**: Unchanged `{ success, data, meta }`.
- **Required Filtering & Pagination Behavior**: Match exact `full_account_no` or `appl_no` (case-insensitive, exact trimmed equality) inside the stored procedure.
- **Expected Request-Count Improvement**: Cuts exact account lookup from 1–5 paginated requests down to **1 request**.
- **Authorization & Branch Restrictions**: Enforce tenant, user role, and branch scoping on every lookup.
- **Required Regression Tests**: Exact match on `full_account_no`, exact match on `appl_no`, leading-zero account numbers, closed/inactive account filtering parity, and cross-branch denial.

---

## 3. Deposit Customer Pagination Metadata (`GET /api/MemberList`, `GET /api/GroupList` → `/api/deposits/accounts/customers`)

- **Existing Endpoints**:
  - Laravel `GET /api/MemberList` and `GET /api/GroupList`
  - Next.js BFF `GET /api/deposits/accounts/customers`
- **Current Request Parameters**: `kind` (`member` | `group`), `keyword`, `customer_id`, `branch_id`, `page`, `per_page`.
- **Current Response Structure**:
  - Laravel returns `{ success: true, data: [...], meta?: { total, page, per_page, last_page, has_more } }`.
  - Next.js BFF `/api/deposits/accounts/customers` currently normalizes `data` to `DepositCustomer[]` (a flat array) and omits `meta`, forcing `searchDepositCustomersPage` in `customer-lookup.adapter.ts` to synthesize `hasMore = items.length === perPage`.
- **Identified Performance Problem**:
  - When a page happens to contain an exact `perPage` count on the final page, the UI renders an extra "Next" page that returns 0 rows (`items.length === 0`); conversely, accurate total counts cannot be shown without `meta.total` and `meta.last_page`.
- **Proposed Backward-Compatible Request & Response Changes**:
  - Guarantee `meta: { total, page, per_page, last_page, has_more }` is returned consistently by both `GET /api/MemberList` and `GET /api/GroupList`.
  - Expose top-level optional `meta` on `/api/deposits/accounts/customers` while keeping `data: DepositCustomer[]` intact for existing array consumers.
- **Authorization & Branch Restrictions**: Preserve caller branch restriction and `status_cd=1` filtering; `meta.total` must reflect the branch-scoped filtered count, never a global count.
- **Required Regression Tests**: Exact page boundary (`total % per_page === 0`), filtered keyword count accuracy, and branch-restricted count isolation.

---

## 4. KYC Status Count Aggregation (`GET /api/MemberKycList`)

- **Existing Endpoint**: `GET /api/MemberKycList` (via `/api/onboarding/member-kyc`).
- **Current Request Parameters**: `page`, `per_page`, `member_kyc_id`, `member_id`, `branch_id`, `doc_type_cd`, `verify_status` (`0 | 1 | 2`), `is_active`, `keyword`.
- **Current Response Structure**: `{ success: true, data: [...], meta: { total, page, per_page, last_page, has_more } }`.
- **Identified Performance Problem**:
  - To display counts for Pending (`0`), Verified (`1`), and Rejected (`2`) tabs alongside the active list, the frontend previously issued **4 separate requests** (1 active tab page + 3 `per_page=1` count probes). Phase 02 frontend optimization reuses the active tab's `meta.total` to reduce this to **3 requests**, but the 2 inactive status counts still require separate count-only round trips whenever filters change.
- **Proposed Backward-Compatible Request Parameters**: Optional `include_status_counts=1` (boolean flag) or a dedicated summary endpoint.
- **Proposed Response Structure**: Extend `meta` backward-compatibly with:
  ```json
  "counts": { "pending": 0, "verified": 0, "rejected": 0 }
  ```
- **Required Filtering & Pagination Behavior**: Compute grouped counts (`verify_status` `0`, `1`, `2`) within the same stored procedure using the same active `branch_id`, `doc_type_cd`, `is_active`, and `keyword` filters (ignoring only `verify_status` for the summary totals).
- **Expected Request-Count Improvement**: Reduces Customer KYC initial load and filter updates from **3 requests** (originally 4) down to **1 request**.
- **Authorization & Branch Restrictions**: Counts must obey branch and organization scoping identical to the list query.
- **Required Regression Tests**: Counts consistency across filter changes (`branch_id`, `doc_type_cd`, `is_active`, `keyword`), parity when a tab is empty, and non–head-office branch scoping.

---

## 5. Account Ledger Category-ID Filtering (`GET /api/AcctLedgerList`)

- **Existing Endpoint**: `GET /api/AcctLedgerList` (via `/api/master/acct-ledger`).
- **Current Request Parameters**: `page`, `per_page`, `ledger_id`, `mainhd_id`, `keyword`, `ledger_type`, `categ_name`, `is_active`.
- **Current Response Structure**: `{ success: true, data: [...], meta: { total, page, per_page, last_page, has_more } }`.
- **Identified Performance Problem**:
  - `GET /api/AcctLedgerList` accepts `categ_name` (max 100 chars) instead of `categ_id`. In `AcctLedgerView.tsx`, if a selected category's name exceeds 100 characters, the UI falls back to fetching **all pages (`per_page=200`)** sequentially and filtering/paginating in memory. Filtering by name is also fragile if category names share prefixes or are edited.
- **Proposed Backward-Compatible Request Parameters**: Support optional numeric `categ_id` alongside existing `categ_name` and `mainhd_id` filters.
- **Proposed Response Structure**: Unchanged `{ success, data, meta }`.
- **Required Filtering & Pagination Behavior**: Filter by `categ_id` in the stored procedure before calculating `meta.total` and `LIMIT/OFFSET` pagination.
- **Expected Request-Count Improvement**: Eliminates multi-page client catalog scans for long category names, reducing worst-case filter load from `N` requests to **1 request**.
- **Authorization & Branch Restrictions**: Preserve existing head-office/organization master access controls.
- **Required Regression Tests**: Exact `categ_id` filtering, combination with `mainhd_id` / `keyword` / `is_active`, and backward compatibility with `categ_name`.

---

## 6. Efficient Master-Data & Opening Balance Retrieval (`GET /api/OpeningLedgerBalanceList`, `GET /api/AcctLedgerList`, `GET /api/AcctCategoryList`, `GET /api/AcctHeadList`, `GET /api/BranchList`, `GET /api/VirtualBank*`)

- **Existing Endpoints**:
  - `GET /api/OpeningLedgerBalanceList`
  - `GET /api/AcctLedgerList`, `GET /api/AcctCategoryList`, `GET /api/AcctHeadList`
  - `GET /api/BranchList` (for full selector dropdowns where >200 branches or full lists are loaded)
  - `GET /api/VirtualBankList`, `GET /api/VirtualBankConfigList`, `GET /api/VirtualBankMappingList`
- **Current Request Parameters**: Fixed page loops (`page=1..N`) with `per_page` capped (e.g., 200) or ignored (`VirtualBank*` endpoints ignore `per_page`, requiring serial `while (true)` pagination until `hasMore === false`).
- **Identified Performance Problem**:
  - `GeneralLedgerOpening.tsx` must sequentially paginate up to 25 pages each across ledgers, categories, main heads, and saved opening balances before rendering the editable grid, and `VirtualAccountConfigForm.tsx` / `virtual-bank-client.ts` loops `page=1..N` sequentially for banks, configs, mappings, and branches.
- **Proposed Backward-Compatible Enhancements**:
  1. Add optional `all=1` or higher documented `per_page` / lightweight `fields=summary` (option/label projection) parameter on read-only master list stored procedures (`AcctCategoryList`, `AcctHeadList`, `BranchList`, `VirtualBankList`).
  2. Support `per_page` (up to 200) on `GET /api/VirtualBankList`, `GET /api/VirtualBankConfigList`, and `GET /api/VirtualBankMappingList`, plus `meta.total`/`meta.last_page` to enable parallel or single-shot reads where appropriate.
  3. Provide an aggregate/server-joined ledger opening workspace endpoint (or extended `OpeningLedgerBalanceList` mode returning unentered active ledgers alongside saved balances, sorted and paginated server-side while returning global `total_debit`, `total_credit`, `difference`, and `saved_count` in `meta`).
- **Expected Request-Count Improvement**: Cuts multi-page sequential chains in GL Opening Balance (`4 * N` requests) and Virtual Account Setup down to **1–4 single-page requests**.
- **Authorization & Branch Restrictions**: GL opening balance queries must enforce `branch_id` and `year_id` isolation per user scope; non-admin/non-HO users must only see their own branch totals.
- **Required Regression Tests**: Large-catalog (>200 ledgers) pagination accuracy, running trial balance totals (`total_debit`, `total_credit`, `difference`) matching all rows (not just page 1), and branch isolation.
