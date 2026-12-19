> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

**Start here:** [PROMPT_6_API_INTEGRATION_GUIDE.md](PROMPT_6_API_INTEGRATION_GUIDE.md) and [BACKEND_DEPLOYMENT_VERIFICATION.md](BACKEND_DEPLOYMENT_VERIFICATION.md). This is a partial handover; do not infer missing response schemas.

# Lending & Loan APIs — Index

Every loan API that sits on top of the loan masters (schemes, charges, slabs, eligibility parameters, loan account). They cover the full lifecycle:

```
Borrower lookup → Application (individual / JLG group) → Field verification → Eligibility check
  → Sanction preview (KFS) → Approval (opens loan account + schedule) → Disbursement (tranches)
  → Collections (regular / overdue / advance / group) → Adjustments → Closure
  → Monitoring (PAR / NPA / defaulters / reports / dashboard)
```

| Doc | Screen(s) | Endpoints |
|-----|-----------|-----------|
| [01_LoanApplication.md](01_LoanApplication.md) | Borrower KYC registry, LOS Applications, Application Tracking, Credit Assessment | `LoanBorrowerLookup`, `LoanApplicationList`, `LoanApplicationGet`, `LoanApplicationQuote`, `LoanApplicationAdd`, `LoanApplicationBulkAdd`, `LoanApplicationEdit`, `LoanApplicationStatus`, `LoanApplicationTimeline`, `LoanEligibilityCheck` |
| [02_LoanApplicationChildren.md](02_LoanApplicationChildren.md) | Application drawer tabs | `LoanApplicationCharge*`, `LoanApplicationGuarantor*`, `LoanApplicationMortgage*`, `LoanApplicationProject*`, `LoanApplicationDepositFreeze*` |
| [03_LoanVerificationApproval.md](03_LoanVerificationApproval.md) | Field Verification, Approval / Sanction | `LoanInspectionList`, `LoanInspectionPhotoGet`, `LoanInspectionAdd`, `LoanInspectionEdit`, `LoanSanctionPreview`, `LoanApprovalList`, `LoanApprovalAdd` |
| [04_LoanDisbursement.md](04_LoanDisbursement.md) | Disbursement | `LoanDisbursementList`, `LoanDisbursementPreview`, `LoanDisbursementAdd`, `LoanDisbursementApprove` |
| [05_LoanBook.md](05_LoanBook.md) | Active Loan Book, Repayment / Amortization Schedule, Member Ledger | `LoanBookList`, `LoanAccountGet`, `LoanScheduleList`, `LoanMemberLedger` |
| [06_LoanCollection.md](06_LoanCollection.md) | LMS Collections, Loan Recovery, Advance Collection, Overdue Recovery | `LoanCollectionList`, `LoanCollectionMemberList`, `LoanCollectionDue`, `LoanCollectionSheet`, `LoanCollectionAdd`, `LoanCollectionBulkAdd`, `LoanCollectionApprove`, `LoanCollectionReverse`, `LoanAdvanceList`, `LoanOverdueList` |
| [07_LoanAdjustmentClosure.md](07_LoanAdjustmentClosure.md) | Loan Adjustment, Loan Closure | `LoanAdjustmentList`, `LoanAdjustmentAdd`, `LoanClosurePreview`, `LoanClosureAdd`, `LoanClosureList` |
| [08_LoanMonitoring.md](08_LoanMonitoring.md) | PAR / NPA Monitor, Defaulters, Portfolio Reports, Lending Dashboard | `LoanParSummary`, `LoanNpaMark`, `LoanDefaulterList`, `LoanDefaulterMark`, `LoanPortfolioReport`, `LoanDashboardSummary` |

Masters used by the lending forms are documented in `api_docs/` and are unchanged: `LoanSchemeList`, `LoanSchemeSlabList`, `LoanSchemeChargesList`, `LoanChargesList`, `LoanEligibilityParameterList`, `LoanAccount*` (see `api_docs/LoanAccount.md`), `GroupList`, `CenterList`, `StaffList`, `BranchList`, `ApplOptionsList`, `MemberList`, `MemberKycList`, `SavingsTransaction*`.

> **Loan book list name.** The guide called the loan-book list `LoanAccountList`, but that route already exists (account master, `api_docs/LoanAccount.md`) and is kept unchanged. The loan-book screen uses **`GET /api/LoanBookList`** (DPD, bucket, dues, summary) and **`GET /api/LoanAccountGet`** for the detail drawer.

---

## Conventions

| Item | Value |
|------|-------|
| Base URL | `http://116.193.129.229:8080/api` |
| Auth | `Authorization: Bearer {token}` on every endpoint (from `POST /api/auth/login`) |
| Headers | `Accept: application/json`; `Content-Type: application/json` (or `multipart/form-data` for uploads) |
| Database | `priomicro_basundhara` (tenant) — all business rules live in `USP_LOAN_*` procedures |
| Dates | `dd/mm/yyyy`; date-times `dd/mm/yyyy HH:mm:ss` (ISO input remains accepted for compatibility; database/procedure values stay ISO) |
| Booleans | Request: `true/false` or `1/0`. Response: `true/false` |
| Amounts | Numbers with up to 2 decimals (e.g. `3483.84`) |
| Audit | Every write is logged to `trans_audit_log` (`GET /api/AuditLogList`) |

Date rules, nested input handling, timestamp preservation, and frontend parsing: see [project date conventions](../api_docs/README.md).

### Response envelope

```json
{ "success": true, "message": "Loan applications retrieved successfully", "data": [ ], "meta": { "total": 1, "page": 1, "per_page": 50, "last_page": 1, "has_more": false } }
```

- Lists are paginated with `page` / `per_page` (default 50, max 200). Some lists add page-header KPIs in **`meta.summary`** (computed over all filters, so the frontend never sums rows).
- Errors: `{ "success": false, "message": "...", "errors": { "field": ["..."] } | null, "data": null }`.

| HTTP | When |
|------|------|
| `200` / `201` | OK / created |
| `401` | Missing or invalid token |
| `404` | The record (application, loan account, collection, member …) was not found |
| `422` | Validation error (field `errors`) or a business rule failed (`message` explains it, e.g. *"Application needs a Positive field verification before approval"*) |
| `500` | Unexpected server error |

### Response field naming

- Keys are `snake_case` versions of the DB columns. Coded fields come in pairs: `xxx_cd` (code) + `xxx` (label), e.g. `appl_status_cd: 2`, `appl_status: "Apporved"` (labels are the `mst_appl_options` descriptions — map them to your locale files).
- Formatted numbers: `application_no` (`LA-2026-00001`), `loan_account_no` (`LN-2026-00005`, the formatted reference number), `disbursement_no` (`DB-000001`), `trans_no` (`LC-0000001`), `mortgage_no` (`MG-00001`), `adjustment_no` (`ADJ-000001`).
- Uploaded files return `*_path` (relative) and `*_url` (public URL).
- Typo columns are exposed with clean names: `Cust_Id_Primay` → `cust_id_primary`.

---

## Lookup codes (`GET /api/ApplOptionsList?opt_grp_id=<id>`)

| Field | Group | Codes |
|-------|-------|-------|
| `cust_type_cd` | 34 | 1 Group (JLG), 2 Individual |
| `repay_duration_cd` (application) | 8 | 1 Daily, 2 Weekly, 3 Fortnightly, 4 Monthly, 5 Bi-Monthly, 6 Quarterly, 7 Half Yearly, 8 Yearly |
| `repay_schedule_cd` (sanction) | 22 | 1 Daily, 2 Weekly, 3 Monthly, 4 Balloon |
| `appl_status_cd` | 37 | 1 Submitted, 2 Approved, 3 Rejected, 4 Resubmission |
| `inspection_result_cd` | 38 | 1 Positive (Verified), 2 Negative (Mismatch), 3 Re-Inspection (Re-visit) |
| `approval_status_cd` | 39 | 1 Approved, 2 Rejected, 3 Revision (→ application Resubmission) |
| `ln_status_cd` | 40 | 1 Active, 2 Closed, 3 Approval Pending |
| `payment_mode_cd` | 41 | 1 Cash, 2 Bank Cheque (unsupported on loan apps/disbursements without `Cheque_No` column), 3 Bank Transfer, 4 S/B Account, 5 Adjustment (system) |
| `freeze_type_cd` | 42 | 1 Full, 2 Partial |
| `freeze_status_cd` | 43 | 1 Active, 2 Released |
| `collateral_type_cd` | 44 | 1 Certificates, 2 Vehicles, 3 Land/Property, 4 Jewellery, 5 Others |
| `ownership_type_cd` | 45 | 1 Self, 2 Joint, 3 Third Party |
| `tr_status_cd` (collections, charges, adjustments) | 48 | 1 Entered (pending approval), 2 Approved, 3 Rejected, 4 Reversed, 5 Deleted / Cancelled |
| `deduct_during_cd` (charges) | 23 | 1 Application, 2 Before Sanction, 3 During Sanction, 4 Before Disbursement, 5 During Disbursement |
| `intt_type_cd` / `repay_type_cd` (scheme) | 19 / 18 | e.g. Reducing / Flat; EMI Based / … |

### Computed values (no code in the DB)

| Value | Rule |
|-------|------|
| Application `stage` | `disbursed` → `disbursement_pending` → `sanctioned` → `rejected` → `approval` (latest inspection Positive with `all_verified = true`) → `field_verification` |
| `current_owner` | `field_verification` → Field officer, `approval` → Credit committee, `sanctioned` → Cashier, `disbursed` / `rejected` → Branch manager |
| Inspection "Pending" | `LoanInspectionList?pending_only=1` (applications with no inspection row) |
| Approval "Waiting" | `LoanApprovalList?pending_only=1` (applications waiting for a decision) |
| `dpd` | Days since the oldest unpaid installment due date |
| `bucket` | `npa` when `is_npa` or `dpd ≥ scheme NPA days` (default 90); `par` when `dpd > 0`; else `current` |
| Schedule `status` | `Paid`, `Partly Paid`, `Due` (falls due today / next unpaid), `Overdue` (past due, unpaid), `Upcoming`, `Closed` |

---

## How the money works (applies to every LMS screen)

- **Demand** = active `trans_loanac_schedule` rows minus waivers. Approved collections (`tr_status_cd = 2`) pay the demand oldest-first, principal and interest separately.
- **Collection split**: penalty → interest → principal. Penalty (when the scheme has `Is_Overdue = 1`) = scheme overdue rate × base (`OverdueOn_Cd`: overdue principal / EMI / outstanding) × (DPD − grace days) / 365, less penalty already paid.
- **Advance**: `is_advance = true` pays future installments (principal capped at the outstanding).
- **Vouchers**: every disbursement, collection, waiver and closure posts a double-entry voucher in `trans_vouchers` **when all ledgers are mapped** (see setup). Otherwise the money movement is still saved and the response carries `voucher_id: null` with a `voucher_note` explaining which ledger is missing.
- **Maker-checker**: if `mst_settings_maker_checker` has an active rule for the voucher type (1 = collections, 2 = disbursements) and the amount is ≥ the threshold, the entry is saved as pending (`tr_status_cd = 1` / `approval_status = "pending"`) and must be approved by **another user with the checker role** (`LoanCollectionApprove` / `LoanDisbursementApprove`). Only one pending entry per loan is allowed.

---

## Backend setup checklist (one-time, per tenant)

| Item | Where | Why |
|------|-------|-----|
| Code series `loan_application`, `loan_account`, `loan_disbursement`, `loan_collection`, `loan_mortgage`, `loan_adjustment`, `loan_deposit_freeze` | `mst_code_series` (rows already added) | Numbers like `LA-2026-00001`, `DB-000001`, `DF-000001` |
| Cash ledger | `mst_settings_global` Id **101** (Value = `Ledger_Id`) | Cash side of vouchers |
| Bank ledger | `mst_settings_global` Id **102** | Cheque / bank transfer side |
| Other-deduction ledger | `mst_settings_global` Id **103** | `other_deduction` on disbursement |
| Penalty income ledger (fallback) | `mst_settings_global` Id **104** | Used when the scheme has no `OdIntt_Ledger` |
| Waiver expense ledger | `mst_settings_global` Id **105** | Debit side of waivers |
| Scheme ledgers | `mst_loan_scheme.Loan_Ledger`, `Intt_Ledger`, `OdIntt_Ledger` (`LoanSchemeEdit`) | Principal / interest / penalty |
| Charge ledger | `mst_loan_charges.Charges_Gl` (`LoanChargesEdit`) | Processing fee etc. |
| S/B account ledger | the savings scheme ledger | Disbursement mode 4 |
| Maker-checker rules | `mst_settings_maker_checker` (`MakerChecker` API) | Voucher type 1 = collections, 2 = disbursements |
| Public file links | run `php artisan storage:link` once on the server | `consent_document_url` / `photo_url` open in the browser |

Settings 101–105 are created with an empty value; until they are set, everything works but vouchers are skipped (`voucher_note`).

---

## Known limitations (gaps from the design)

| # | Gap | What the API does today |
|---|-----|-------------------------|
| G1 | No dedicated numeric credit score table (`score`, `risk_grade`) | `LoanEligibilityCheck` evaluates live rules and FOIR (`internal_score: null`, `score_status: "unavailable"`); **`POST /api/LoanCreditAssessmentAdd`** / **`GET /api/LoanCreditAssessmentList`** persist independent qualitative recommendations and live eligibility snapshots into `trans_audit_log` (surfaced in `LoanApplicationTimeline` as `credit_assessment`). Numeric internal scoring requires a DBA schema extension. |
| G2 | No "Draft" application status | Not supported — applications start as Submitted. |
| G3 | No adjustment table | Waivers and capitalization are stored as `trans_loan_collection` rows with payment mode 5 (Adjustment) and written to the schedule (`Principal_Waived` / `Interest_Waived`). **Correction (type 3) is rejected** — reverse the collection and enter it again. |
| G4 | No advance flag on collections | Advance collections are identified by their narration (*Advance collection*); `LoanAdvanceList` derives `adjusted_amount` / `balance_advance` from installments that have since fallen due. |
| G5 | No closure record | Closure posts a *Loan closure* collection and closes the account; the closure date / settlement are read back from that collection. There is no "Proposed" state. |
| G6 | No legal-action table | Only the defaulter flag + list (with guarantor contacts). Legal case tracking is not available. |
| G7 | NEFT / UPI not in payment modes | Send them as `3` Bank Transfer with the UTR in `reference_no` / `trans_ref_no`. |
| — | PDF export | `LoanPortfolioReport` supports `json`, `csv`, `xlsx`. |

---

## Sources

- Procedures: `database/procedures/priomicro_basundhara_loan_common.sql`, `_loan_application.sql`, `_loan_sanction.sql`, `_loan_servicing.sql`, `_loan_monitoring.sql`
- Services: `app/Services/LoanApplicationService.php`, `LoanOriginationService.php`, `LoanServicingService.php`, `LoanMonitoringService.php`
- Controllers: `app/Http/Controllers/Api/LoanApplicationController.php`, `LoanApplicationChildController.php`, `LoanOriginationController.php`, `LoanDisbursementController.php`, `LoanBookController.php`, `LoanCollectionController.php`, `LoanAdjustmentController.php`, `LoanMonitoringController.php`
