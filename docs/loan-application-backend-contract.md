# MFIN Portal Loan Application Backend Contract & Integration Map

This document records every verified BFF-to-Laravel endpoint, payload contract, calculation rule, and identified backend gap (`BACKEND_REQUIRED`) discovered during inspection of `src/features/los/`, `src/app/api/los/`, `src/features/master/`, and `src/features/onboarding/`.

> Note: The Laravel backend PHP/SQL repository is not hosted inside this frontend workspace (`d:\Priority Solution\MFin_Portal`; `0` `.sql` files exist in this repository). Database table names below reflect the target specification mapped against verified Next.js TypeScript contracts and Laravel API docs under `docs/`.

---

## 1. BFF Request Management & Signal Forwarding

All browser GET/mutation requests under `src/features/los/services/los-client.ts` now route through `src/lib/client` (`bffGet`, `bffMutate`, `dedupeRequest`, `buildBffSearchParams`) with:
- In-flight request deduplication & `AbortSignal` per-subscriber forwarding across all 13 routes in `src/app/api/los/**` and `src/features/los/services/los.service.ts`
- `ttlMs: 0` (`scope: "auth"`) so sensitive loan application records, member KYC statuses, savings balances, and approval queues are **never cached**
- Targeted cache/dedupe invalidation on every LOS mutation (`los:applications:*`, `los:application:*`, `los:approvals:*`, `los:inspections:*`, `los:children:*`, `los:sanction-preview:*`)

---

## 2. Verified API Endpoints & Schema Contracts

| Operation | Next.js BFF Route | Laravel Upstream Endpoint | Verified Payload / Contract Notes |
| --- | --- | --- | --- |
| List Applications | `GET /api/los/applications` | `GET /api/LoanApplicationList` | Supports `page`, `per_page`, `keyword`/`search`, `stage`, `scheme_id`, `branch_id`, `fo_id`, `cust_type_cd`, `appl_status_cd`, `member_id`, `group_id`, `from_date`, `to_date` |
| Get Detail | `GET /api/los/applications/[id]` | `GET /api/LoanApplicationGet` | Returns `LoanApplicationDetail` incl. `cust_id_primary`, `cust_id_joint1`, `cust_id_joint2`, `members`, `charges`, `guarantors`, `mortgages`, `project`, `deposit_freezes` |
| Create Individual | `POST /api/los/applications` (`action: "create"`) | `POST /api/LoanApplicationAdd` | Sends `cust_type_cd: 2`, `cust_id_primary`, `cust_id_joint1?`, `cust_id_joint2?`, `scheme_id`, `purpose_id?`, `appl_amount`, `appl_tenure`, `repay_duration_cd`, `payment_mode_cd`, conditional bank/cheque/sb/adjustment fields, `fo_id?`, `branch_id?`, `remarks?` |
| Create Group Bulk | `POST /api/los/applications` (`action: "bulk_create"`) | `POST /api/LoanApplicationBulkAdd` | Header-level `group_id`, `center_id?`, `scheme_id`, `purpose_id?`, `appl_tenure`, `repay_duration_cd`, `fo_id?`, `branch_id?`, `payment_mode_cd`, bank/cheque/adjustment fields + `members[]` |
| Edit Application | `POST /api/los/applications` (`action: "edit"`) | `POST /api/LoanApplicationEdit` | Updates editable applications (`appl_status_cd` 1 or 4 without `loan_account_id`); supports `members[]` for Group edit |
| Status Update | `POST /api/los/applications` (`action: "status"`) | `POST /api/LoanApplicationStatus` | Updates `appl_status_cd` (1 Submitted, 2 Approved, 3 Rejected, 4 Resubmission) |
| Timeline | `GET /api/los/applications/[id]/timeline` | `GET /api/LoanApplicationTimeline` | Returns `LoanApplicationTimelineEvent[]` (`seq`, `stage`, `date`, `by`, `result`, `amount`, `ref_no`, `remarks`) |
| Eligibility | `GET /api/los/applications/[id]/eligibility` | `GET /api/LoanEligibilityCheck` | Returns `LoanEligibilityResult` (`foir_percent`, `max_eligible_amount`, `checks[]`) |
| Sanction Preview | `GET /api/los/sanction-preview` | `GET /api/LoanSanctionPreview` | Requires persisted `application_id`; never called with temporary/fabricated IDs during new creation |
| Charges | `GET/POST /api/los/charges` | `GET/POST /api/LoanApplicationCharge*` | `List`, `Add`, `Edit`, `Status` |
| Guarantors | `GET/POST /api/los/guarantors` | `GET/POST /api/LoanApplicationGuarantor*` | `List`, `Add`, `Edit`, `Status` (release) |
| Mortgages | `GET/POST /api/los/mortgages` | `GET/POST /api/LoanApplicationMortgage*` | `List`, `Add`, `Edit`, `Status` (release) |
| Projects | `GET/POST /api/los/projects` | `GET/POST /api/LoanApplicationProject*` | `List`, `Add`, `Edit` |
| Deposit Freezes | `GET/POST /api/los/deposit-freezes` | `GET/POST /api/LoanApplicationDepositFreeze*` | Retained in Application Drawer (`LosApplicationDrawer.tsx`) |
| Borrower Lookup | `GET /api/los/borrowers` | `GET /api/LoanBorrowerLookup` | Returns `LoanBorrowerLookupItem[]` (`member_id`, `active_loan_count`, `loan_cycle`, `pending_application_no`, `overdue_amount`, `kyc_verified`) |
| ROI Slabs | `GET /api/master/loan-roi-slabs` | `GET /api/LoanSchemeSlabList` | Filtered by `scheme_id`, `amount`, `effective_on`, `is_active` |
| Group Roster | `GET /api/onboarding/group-member-mapping` | Group Member Mapping API | Paginated (`page`, `per_page <= 200`, `keyword`, `group_id`, `is_active`) |
| S/B Accounts | `GET /api/deposits/accounts` | Deposit Accounts List API | Filtered to `member_id`, `deposit_type_cd: 1`, `status_cd: 1`, `is_closed: false` |
| Member 360 | `GET /api/onboarding/member-360` | `GET /api/Member360Get` | Returns KYC docs, groups, active/historical `loans`, `applications` |

---

## 3. Financial Calculation & ROI Slab Precedence Rules

Implemented in `src/features/los/applications/utils/loan-calculations.ts` using **exact integer-paise `BigInt` arithmetic**:
1. **Slab Resolution**: Filters active slabs matching `schemeId`, `minAmount <= amount <= maxAmount`, and `effectFrom <= applicationDate`. Precedence orders by latest `effectFrom` descending, then narrowest amount span. Multiple matching active slabs sharing the top `effectFrom` trigger an explicit `ambiguous` validation blocker rather than picking an arbitrary rate. Zero matching slabs block submission (`missing`).
2. **Repayment Unit**: Derived strictly from verified `LoanSchemeSlab.repayScheduleCd` / `LoanSchemeSetup.repayScheduleCd` (`repayScheduleDesc`) via `mst_appl_options` group 22. Weekly/monthly units are never silently converted.
3. **Calculation Methods**:
   - **Zero Interest (`roi === 0`)**: Exact equal division of principal in paise; last installment absorbs exact rounding remainder.
   - **Per-₹1,000 Chart (`slab.amtPer1000 > 0`)**: `installment = round((principal / 1000) * amtPer1000)`.
   - **Flat Rate (`inttTypeDesc` flat / `inttTypeCd === 1 && repayTypeCd === 1`)**: `totalInterest = principal * roi * (installments / periodsPerYear)` reconciled to exact paise across installments.
   - **Reducing Balance (EMI)**: `P * r * (1+r)^n / ((1+r)^n - 1)` with exact final-installment principal closing adjustment (`sum(principalDue) === principal`).

---

## 4. Application Status Conflict Resolution (Section 18)

- Specification note: business requirement text mentioned initial status `= 3`.
- Verified repository contract (`src/features/los/los-application.constants.ts` & `mst_appl_options` group 37):
  - `1 = Submitted`
  - `2 = Approved`
  - `3 = Rejected`
  - `4 = Resubmission`
- Resolution: Frontend **never defaults** unsaved records to `appl_status_cd = 3` (which means **Rejected** in MFIN). Unsaved UI state is labelled **Unsaved draft (local)**, and persisted status relies strictly on backend-returned `appl_status_cd` / `appl_status`.

---

## 5. Identified Gaps Requiring Backend Extension (`BACKEND_REQUIRED`)

The following requested capabilities exceed the currently deployed Laravel contracts in this workspace and are explicitly flagged in the UI rather than silently discarded or fabricated:

1. **Loan Purpose Master Lookup**: No `LoanPurpose` endpoint or `mst_appl_options` purpose group exists. Individual applications accept an optional numeric `purpose_id`, while group member rows persist `loan_purpose` text (`LoanApplicationBulkAddMember`).
2. **Pre-Application Backend Quotation API**: `GET /api/LoanSanctionPreview` requires an existing `application_id`. New unsaved applications display clearly labelled **Indicative Estimate** calculations until saved/edited with a persisted `application_id`.
3. **Group Member-Level Contract Overrides (`LoanApplicationBulkAdd`)**: Currently `appl_tenure`, `repay_duration_cd`, `payment_mode_cd`, and consolidated bank/cheque details live at the **Group Header** level (`LoanApplicationBulkAddInput`), while `LoanApplicationBulkAddMember` accepts only `{ customer_id, requested_amount, loan_purpose, monthly_income, monthly_expense, existing_loan_obligation }`. Per-member tenure, ROI slab ID, individual payment mode, individual S/B account ID, and individual bank account details require extending `LoanApplicationBulkAdd` / `LoanApplicationEdit` stored procedures (`mst_loan_application_batch` / `mst_loan_application_bulk`).
4. **Individual Household Persistence (`LoanApplicationAdd`) & Itemized Household Breakdown (`mst_loan_application_household`)**: `LoanApplicationAddInput` does not currently declare `monthly_income`, `monthly_expense`, `existing_loan_obligation`, or itemized income/expense category columns. Currently Group `LoanApplicationBulkAddMember` persists total `monthly_income`, `monthly_expense`, and `existing_loan_obligation`.
5. **Expanded Member Registration Fields**: `educational qualification` is absent from both `Member` and `Member360Profile`.
6. **Loan Project Feasibility & Income/Expense Fields**: `LoanApplicationProject` supports `total_project_cost`, `applicant_contribution`, `other_funding`, `proposed_loan_amount`, `expected_monthly_net_income`, and `existing_monthly_income`, but lacks separate `expected_revenue`, `expected_expenditure`, and formal feasibility/verification status fields.
7. **Slab-Specific Charges BFF Endpoint Alignment**: Server service `listSlabCharges` (`src/features/master/loan-roi-slabs/services/slab-charges.service.ts`) is feature-flagged behind `LOAN_SLAB_CHARGES_DEPLOYED=true`; when disabled, charges fallback to scheme-level configured charges (`fetchLoanSchemeCharges`).
8. **10-Stage Workflow Sub-Events (`KYC Verified`, `Agreement`, `Loan Recommendation`)**: `LoanApplicationTimeline` returns only events actually logged by stored procedures. Unlogged sub-stages remain `Upcoming` unless corroborated by `Member360.kyc` or disbursement state.
