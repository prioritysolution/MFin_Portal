# Loan Portal Frontend API Contract (`LOAN_PORTAL_CONTRACT.md`)

**Target Backend:** PrioSuiteLTE (`priomicro_basundhara` tenant schema)  
**Base URL:** `{API_BASE_URL}/api` (configured e.g. `http://116.193.129.229:8080/api`)  
**Schema Constraint:** Strict Basundhara DBA schema (`priomicro_basundhara.sql`) — zero schema additions. Unsupported domain features fail fast with explicit `422` errors or `null` sentinel values as documented below.

---

## 1. Global Transport, Auth & Date Rules

| Item | Contract |
| --- | --- |
| Auth Header | `Authorization: Bearer {token}` (`POST /api/auth/login`) |
| Headers | `Accept: application/json` · `Content-Type: application/json` (use `multipart/form-data` for `LoanInspectionAdd`/`Edit` with photo file) |
| Dates (Middleware) | Inbound `DD/MM/YYYY` strings are converted recursively to `YYYY-MM-DD`; outbound `YYYY-MM-DD` and `YYYY-MM-DD HH:mm:ss` return as **`DD/MM/YYYY`** and **`DD/MM/YYYY HH:mm:ss`** |
| Success Envelope | `{ "success": true, "message": "...", "data": ..., "meta"?: { "total", "page", "per_page", "last_page", "has_more", "summary"?: {} } }` |
| Error Envelope | `{ "success": false, "message": "...", "errors": { "field": ["..."] } \| null, "data": null }` |
| HTTP Statuses | `200` OK / Idempotent Replay · `201` Created · `401` Unauthenticated · `403` Branch/Menu Forbidden · `404` Not Found · `409` Idempotency Conflict · `422` Validation / Business Rule Failure · `500` Server Error |

### Security & PII Handling
- **`bank_account_no` masking:** Masked as `******7890` on `LoanApplicationList`, `AuditLogList`, and `LoanApplicationGet` when caller is not Admin (`auth_is_admin`) or Head Office (`Is_Head = 1`). Do **not** submit masked `******7890` values back to `LoanApplicationEdit`; omit `bank_account_no` unless intentionally changing it.
- **Inspection photos:** Never construct public `/storage/...` URLs. Fetch photos using authenticated `<img src>` / `fetch` with Bearer token against `photo_url` (`GET /api/LoanInspectionPhotoGet?inspection_id={id}`), served with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

---

## 2. Explicit Feature Support & Disabled States (UI Feature Flags)

The separate Next.js portal MUST respect these verified Basundhara schema boundaries:

| Feature | State | Portal Behavior / API Contract |
| --- | --- | --- |
| Household Income/Expense Section (`household`) | **ON (Strict 9-Field Schema)** | Supported on individual `LoanApplicationAdd`, `LoanApplicationEdit`, and `members[].household` in `member`-mode `LoanApplicationBulkAdd` (`mst_loan_application_household.Loan_Application_Id`). Accepts **only**: `family_member` (`0..127`), `earning_member` (`0..127`, `<= family_member`), `monthly_income`, `agri_income`, `business_income`, `other_income`, `monthly_expenses`, `existing_loan_emi`, `proposed_loan_emi` (each `0..999999.99`). Extra itemized keys (e.g. `applicant_income`, `spouse_income`, `dependents`, `food_expense`, `house_rent`) and `household` on `cust_type_cd = 1` / `legacy` bulk return `422`. |
| Cheque Payment Mode (`payment_mode_cd = 2`, `cheque_no`) | **OFF (Blocked)** | Hide or disable Mode `2` on Loan Application & Loan Disbursement (`422` — `mst_loan_account_disbursement` has no `Cheque_No` column; `cheque_no` returns `null` on list). |
| Bank Transfer (`payment_mode_cd = 3`) & S/B Account (`4`) & Cash (`1`) | **ON** | Mode `1`, `3`, `4` supported on both Application & Disbursement. |
| CIBIL Credit Bureau Verification (`ChkCibil = 1`) | **GATE ACTIVE / EXTERNAL BLOCKER** | `LoanEligibilityCheck` returns `chk_cibil_enabled: true`, `bureau_verification_status: "unavailable"`, `sanction_blocked_by_cibil: true`, `cibil_blocker_reason`. `LoanSanctionPreview` returns `sanction_ready: false` with blocker string. **`LoanApprovalAdd` (`approval_status_cd = 1`) blocks sanction (`422`) while `ChkCibil = 1`**; rejection (`2`) and revision (`3`) remain permitted. **Genuine Dependency:** External credit-bureau integration + DBA schema support for bureau records, or DBA operational decision on `mst_settings_general.ChkCibil`. |
| Independent Credit Assessment & Recommendation Event | **ON (`trans_audit_log` Event Ledger)** | `POST /api/LoanCreditAssessmentAdd` persists recommendation (`approve`/`conditional`/`revision`/`reject`), optional recommended amount/tenure, conditions, and live `eligibility_snapshot` into `trans_audit_log` (menu `LoanCreditAssessment`), surfaced via `GET /api/LoanCreditAssessmentList` and `GET /api/LoanApplicationTimeline` (`stage: "credit_assessment"`). Numeric `internal_score` remains `null` (`score_status: "unavailable"`) pending a dedicated DBA scoring table/model. |
| Internal Numeric Credit Score & Auto-FOIR Loan Sizing | **OFF (DBA Schema Dependency)** | `LoanEligibilityCheck` and `LoanCreditAssessmentAdd` return `internal_score: null`, `score_status: "unavailable"`, `max_eligible_amount: null`. |
| Non-Member Guarantors | **OFF** | `guarantor_id` is required (active member only) on `LoanApplicationGuarantorAdd`. |
| Multi-Photo Field Verification | **SINGLE UPLOAD ONLY** | One `photo` file upload per inspection (`Photo_Path` max 100 chars); string `photo_path` input is `prohibited` (`422`). |
| Group-Linked Individual Loans (`member_terms_mode: "member"`) | **ON (Requires `GrpIndvLn = 1`)** | Enabled in Basundhara (`GrpIndvLn = 1`); creates one individual application per member sharing `batch_id` + UUID `request_id` idempotency. |
| Interest Amount Cap (`mst_loan_application.Intt_Amount`) | **LIMIT `<= 999999.99`** | Total calculated interest above `₹9,99,999.99` is rejected (`422`). |

---

## 3. Lookup Option Codes & Paired Constraints

Fetch via `GET /api/ApplOptionsList?opt_grp_id={id}`:

| Group ID | Field | Verified Option Codes |
| --- | --- | --- |
| `8` | `repay_duration_cd` | `1` Daily, `2` Weekly, `3` Fortnightly, `4` Monthly, `5` Bi-Monthly, `6` Quarterly, `7` Half Yearly, `8` Yearly |
| `18` | `repay_type_cd` | Scheme / Approval repayment type |
| `19` | `intt_type_cd` | Scheme interest calculation method (e.g. Reducing / Flat) |
| `22` | `repay_schedule_cd` | `1` Daily, `2` Weekly, `3` Monthly, `4` Balloon |
| `23` | `deduct_during_cd` | `1` Application, `2` Before Sanction, `3` During Sanction, `4` Before Disbursement, `5` During Disbursement |
| `34` | `cust_type_cd` | `1` Group (JLG), `2` Individual |
| `37` | `appl_status_cd` | `1` Submitted, `2` Apporved *(DB spelling)*, `3` Rejected, `4` Resubmission |
| `38` | `inspection_result_cd` | `1` Positive, `2` Negetive *(DB spelling)*, `3` ReInspection |
| `39` | `approval_status_cd` | `1` Approved, `2` Rejected, `3` Revision |
| `40` | `ln_status_cd` | `1` Active, `2` Closed, `3` Approval Pending |
| `41` | `payment_mode_cd` | `1` Cash, `2` Bank Cheque *(disabled on loan flow)*, `3` Bank Transfer, `4` S/B Account, `5` Adjustment *(system)* |
| `49` | `intt_on_cd` | `1` Day Basis, `2` Month Basis |

### Mandatory Option 22 ↔ Option 8 Pairing Rule
- `repay_schedule_cd = 1` (Daily) → `repay_duration_cd = 1` (Daily)
- `repay_schedule_cd = 2` (Weekly) → `repay_duration_cd = 2` (Weekly)
- `repay_schedule_cd = 3` (Monthly) → `repay_duration_cd = 4` (Monthly)
- `repay_schedule_cd = 4` (Balloon) → `repay_duration_cd = 4` (Monthly)

---

## 4. Reference & Lookup Endpoints

### `GET /api/LoanSchemeList`
Adds `intt_on_cd`, `intt_on` (e.g. `"Month Basis"`), and `is_savings_linked_cr` (`boolean`) alongside `repay_schedule_cd`, `is_guarantor_reqd`, `is_mortgage_reqd`, `roi_percent`.

### `GET /api/LoanPurposeList`
Returns paginated active loan purposes (`purpose_id`, `purpose_name`, `purp_cate`, `project_required`, `verification_required`, `is_active`).

### `GET /api/LoanBorrowerLookup` & `GET /api/AgentLoanBorrowerLookup`
Query: `keyword`, `branch_id`, `group_id`, `center_id`, `cust_type_cd` (`1|2`), `eligible_only` (`1|0`, default `1`).  
Returns KYC status (`kyc_verified`, enforcing expiry date & 365-day Re-KYC from `mst_settings_global.Id=10`), `active_loan_count`, `loan_cycle` (distinct loan count + 1 across individual & bulk participations), `overdue_amount`, `pending_application_no`.

---

## 5. Application Quote & Lifecycle

### `POST /api/LoanApplicationQuote` *(Side-Effect-Free Pre-Save Calculator)*
**Request Body:**
```json
{
  "scheme_id": 1,
  "application_date": "15/10/2026",
  "appl_amount": 10000,
  "appl_tenure": 30,
  "repay_duration_cd": 2,
  "purpose_id": 2,
  "member_id": 5
}
```
- Exact whole-rupee slab match on `application_date` (`Min_Amount <= appl_amount <= Max_Amount`); fractional rupee gaps (e.g. `10000.50` between `1000-10000` and `10001-25000`) return `422`.
- Rejects mismatched Option 22 ↔ Option 8 schedule/duration pairs (`422`).
- **Response `200` (`data`):**
```json
{
  "scheme_id": 1,
  "scheme_code": "LS-001",
  "scheme_name": "Micro Business",
  "slab_id": 1,
  "slab_min_amount": 1000,
  "slab_max_amount": 10000,
  "slab_max_duration": 30,
  "repay_schedule_cd": 2,
  "repay_schedule": "Weekly",
  "repay_duration_cd": 2,
  "repay_duration": "Weekly",
  "intt_type_cd": 1,
  "intt_type": "Reducing",
  "intt_on_cd": 2,
  "intt_on": "Month Basis",
  "repay_type_cd": 1,
  "repay_type": "EMI Based",
  "interest_rate": 10.0,
  "principal_amount": 10000.0,
  "tenure": 30,
  "installment_amount": 366.67,
  "final_installment_amount": 366.57,
  "total_interest": 1000.0,
  "total_repayable": 11000.0,
  "application_charges_total": 0.0,
  "sanction_charges_total": 0.0,
  "disbursement_charges_total": 100.0,
  "total_charges": 100.0,
  "net_disbursal_amount": 9900.0,
  "apr_percent": 19.25,
  "purpose_id": 2,
  "purpose_name": "Tailoring",
  "project_required": false,
  "verification_required": true,
  "is_guarantor_reqd": false,
  "is_mortgage_reqd": false,
  "is_savings_linked_cr": true,
  "chk_cibil_enabled": true,
  "savings_balance": 2500.0,
  "required_savings": 2000.0,
  "first_due_date": "22/10/2026",
  "final_due_date": "13/05/2027",
  "schedule_installment_count": 30,
  "schedule_expected_count": 30,
  "schedule_complete": true,
  "schedule_kind": "periodic_amortized",
  "schedule_frequency_basis": "weekly_52",
  "holiday_shift_policy": "allow_on_holiday",
  "fee_reconciliation_basis": "Estimated net disbursal deducts application, sanction, and disbursement charges from principal",
  "fees": [
    {
      "charge_id": 1,
      "charge_name": "Processing Fee",
      "deduct_during_cd": 3,
      "deduct_during": "During Sanction Stage",
      "charge_amount": 100.0,
      "tax_amount": 0.0,
      "total_charge": 100.0,
      "charge_source": "slab"
    }
  ],
  "schedule_preview": [
    {
      "installment_no": 1,
      "due_date": "22/10/2026",
      "opening_principal": 10000.0,
      "principal_due": 333.33,
      "interest_due": 33.34,
      "total_due": 366.67,
      "closing_principal": 9666.67
    }
  ]
}
```

### `POST /api/LoanApplicationAdd` & `POST /api/LoanApplicationEdit`
**Request Fields:**
- Core: `application_id` *(Edit required)*, `application_date` *(DD/MM/YYYY)*, `cust_type_cd` (`1|2`, Edit requires `cust_type_cd` whenever `cust_id_primary` is sent), `cust_id_primary`, `cust_id_joint1`, `cust_id_joint2`, `scheme_id`, `purpose_id`, `appl_amount`, `appl_tenure`, `repay_duration_cd`, `prev_account_id`, `prev_outs_amt`, `fo_id`, `branch_id`, `remarks`, `household` *(individual `cust_type_cd = 2` only: `{ family_member?, earning_member?, monthly_income?, agri_income?, business_income?, other_income?, monthly_expenses?, existing_loan_emi?, proposed_loan_emi? }`; omit on Edit to keep, send `null` on Edit to clear)*.
- Payment Instruction:
  - `payment_mode_cd`: `1` (Cash), `3` (Bank Transfer), `4` (S/B Account), or `null` *(draft without payment details)*.
  - Mode `3` requires: `beneficiary_name`, `bank_account_no`, `ifsc_code` (regex `/^[A-Z]{4}0[A-Z0-9]{6}$/`); optional `bank_name`. Automatically clears `sb_account_id = null`.
  - Mode `4` requires: `sb_account_id` (open approved active borrower S/B account). Automatically clears bank fields (`beneficiary_name`, `bank_name`, `bank_account_no`, `ifsc_code`) to `null`.
  - Mode `1` clears both bank fields and `sb_account_id` to `null`.
- Edit Response (`200`) / Add Response (`201`): full application object (`purpose` populated from `purpose_name ?? member_purposes`, plus computed `interest_rate`, `intt_amount`, `total_loan`, `emi_amount`, `payment_mode_cd`, `payment_mode`, `sb_account_id`, `sb_account_no`, `batch_id`).

### `POST /api/LoanApplicationBulkAdd`
Supports **two** explicit modes:
1. **`member_terms_mode: "legacy"` (default):** Creates one `Cust_Type_Cd = 1` group application with `mst_loan_application_bulk` rows (`customer_id`, `requested_amount`, `loan_purpose`, `monthly_income`, `monthly_expense`, `existing_loan_obligation`).
2. **`member_terms_mode: "member"`:**
   - **Requires:** `request_id` (UUID v4) and `members[]` (>= 1 unique member). Each member accepts `customer_id`, `requested_amount`, and optional per-member overrides: `purpose_id`, `appl_tenure`, `repay_duration_cd`, `payment_mode_cd`, `beneficiary_name`, `bank_name`, `bank_account_no`, `ifsc_code`, `sb_account_id`, `prev_account_id`, `prev_outs_amt`, `remarks`, and `household` (9-field object, included in payload hash). Header `household` is prohibited (`422`).
   - **Idempotency:** Same `request_id` + identical canonical payload → **`200`** `{ batch_id, request_id, replayed: true, applications: [...] }`. Same `request_id` + different payload → **`409`**.
   - **Atomicity:** Any failure on member *k* rolls back the batch header and all prior member applications (`422`).
   - **Fresh Create Response (`201`):**
```json
{
  "success": true,
  "message": "Group member loan applications created successfully",
  "data": {
    "batch_id": 15,
    "request_id": "550e8400-e29b-41d4-a716-446655440001",
    "replayed": false,
    "total_amount": 25000,
    "applications": [ { "application_id": 101, "batch_id": 15, "..." : "..." } ]
  }
}
```

### `GET /api/LoanApplicationBatchGet?request_id={uuid}` or `?batch_id={id}`
- Safe read-only batch recovery endpoint (requires either UUID `request_id` or integer `batch_id`; optional `branch_id` scoped to authenticated user's branch for non-head-office users).
- If both `request_id` and `batch_id` are sent, they must match the same batch (otherwise `404`).
- Returns batch header (`batch_id`, `request_id`, `payload_hash`, `batch_date`, `group_id`, `group_name`, `branch_id`, `application_count`, `total_appl_amount`, `recovery_status`: `"completed"` | `"empty"`) and full `applications[]` (including linked `loan_account_id`, `loan_account_no`, `disbursed_amount`, `ln_status_cd` when sanctioned).

### `GET /api/LoanApplicationList`, `GET /api/LoanApplicationGet`, `POST /api/LoanApplicationStatus`, `GET /api/LoanApplicationTimeline`
- `LoanApplicationList`: `group_id` filter includes both `Cust_Type_Cd = 1` and `Batch_Id`-linked individual loans; `bank_account_no` always masked.
- `LoanApplicationTimeline`: distinct stages `submitted`, `field_verification`, `credit_assessment`, `sanctioned`/`rejected`/`revision`, `disbursement_pending`/`disbursed`, `closed`/`approval_pending`.

### `GET /api/LoanEligibilityCheck?application_id={id}`
*(Read-only evaluation; returns live eligibility rules, FOIR, savings balance, `chk_cibil_enabled`, `bureau_verification_status`, `sanction_blocked_by_cibil`, `cibil_blocker_reason`, `internal_score: null`, `score_status: "unavailable"`.)*

### `POST /api/LoanCreditAssessmentAdd` & `GET /api/LoanCreditAssessmentList?application_id={id}`
- **`POST /api/LoanCreditAssessmentAdd` (`['/los/applications']` edit permission):**
  - **Request:** `{ application_id, recommendation_cd: "approve"|"conditional"|"revision"|"reject", recommended_amount?, recommended_tenure?, assessment_notes, conditions?: string[] }`.
  - Evaluates live `USP_LOAN_ELIGIBILITY_CHECK` snapshot (`foir_percent`, `all_mandatory_passed`, `overdue_amount`, `max_dpd`, `chk_cibil_enabled`, `bureau_verification_status`) and persists the immutable assessment/recommendation event atomically via `USP_AUDIT_LOG_INSERT` (`trans_audit_log`, menu `LoanCreditAssessment`). Never fabricates `internal_score` or bureau verification. Returns `201` with `audit_id`, `assessment_ref`, and full snapshot.
- **`GET /api/LoanCreditAssessmentList?application_id={id}`:** Paginated persisted assessment events for the application (and reflected in `LoanApplicationTimeline` as `stage: "credit_assessment"`).
Returns:
```json
{
  "application_id": 13,
  "cust_type_cd": 2,
  "all_mandatory_passed": true,
  "not_evaluated_count": 0,
  "income_basis": "household_monthly_income",
  "monthly_income": 30000,
  "internal_monthly_debt": 0,
  "external_monthly_debt": 1500,
  "existing_obligation": 1500,
  "proposed_monthly_installment": 3340.8,
  "interest_rate": 10,
  "foir_percent": 16.14,
  "max_eligible_amount": null,
  "outstanding_principal": 0,
  "overdue_amount": 0,
  "max_dpd": 0,
  "active_loan_count": 0,
  "closed_loan_count": 0,
  "loan_cycle": 1,
  "savings_linked_required": true,
  "savings_balance": 2500,
  "required_savings": 2000,
  "savings_link_passed": true,
  "chk_cibil_enabled": true,
  "bureau_verification_status": "unavailable",
  "internal_score": null,
  "score_status": "unavailable",
  "failure_reasons": null,
  "checks": [
    { "member_id": 9046, "member_name": "M2", "param_id": 1, "parameter_name": "Customer Age", "rule": "...", "actual_value": "36", "passed": true, "is_mandatory": true }
  ]
}
```
Note: `passed: null` on a mandatory parameter causes `all_mandatory_passed: false`.

---

## 6. Field Verification, Sanction Preview & Approval

### `POST /api/LoanInspectionAdd` & `POST /api/LoanInspectionEdit` *(multipart/form-data)*
- **Required on Add:** `loan_application_id`, `inspection_date` (`DD/MM/YYYY`), `fo_id`, `inspection_result_cd` (`1` Positive, `2` Negative, `3` Re-Inspection).
- **Optional / Conditional:** `customer_id`, `schedule_visit_date`, `recommended_amount`, `inspection_notes` (`notes`), `latitude` & `longitude` *(required when `FieldGPS = 1` in Basundhara)*, `photo` *(file: jpg/jpeg/png/webp <= 5 MB; required when `inspection_result_cd = 1`)*. Raw `photo_path` string input is **`prohibited`** (`422`).
- **5 Verification Checks (positive result `1` requires all 5 = `true`):**
  - Clean request/response aliases accepted: `applicant_verified`, `residence_verified`, `income_verified`, `business_verified`, `doc_photo_verified`
  - DB column aliases also supported: `applicant_verification`, `residance_verification`, `income_verification`, `busienss_verification`, `doc_photo_verification`
  - `all_verified` is always server-derived from the 5 flags.
- **Photo Retrieval (`GET /api/LoanInspectionPhotoGet?inspection_id={id}`):** Authenticated & branch-scoped binary stream (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`).

### `GET /api/LoanSanctionPreview?application_id={id}&...`
Adds sanction readiness, fee-stage reconciliation, schedule completeness, and repricing fields to KFS header:
- `app_interest_rate`: rate locked on application (`mst_loan_application.Interest_Rate`)
- `repricing_changed`: `boolean` (`sanction rate != app_interest_rate`)
- `sanction_ready`: `boolean`
- `sanction_blockers`: `string[]` (explicit blocker list, e.g. `"Positive field verification required"`, `"CIBIL check enabled (ChkCibil=1) without bureau record"`, missing project/guarantor/mortgage/savings-link/KYC)
- **Fee-stage reconciliation:** `charge_regime` (`"slab"` | `"scheme"`), `application_charges_total`, `sanction_charges_total`, `disbursement_charges_total`, `waived_charges_total`, `already_settled_charges_total`, `total_deductions`, `net_disbursal_amount` (`>= 0`). Agreed term overrides (`Has_Agreed_Charge_Terms = 1`) are respected consistently with disbursement.
- **Schedule completeness semantics:** `schedule_installment_count`, `schedule_expected_count`, `schedule_complete` (`boolean`), `schedule_kind` (`"bullet_maturity"` | `"interest_only_balloon"` | `"periodic_amortized"`), `schedule_frequency_basis` (`"daily_365"` | `"weekly_52"` | `"monthly_12"` | `"actual_365"`), `holiday_shift_policy` (`"shift_next_working_day"` | `"allow_on_holiday"`).
- `apr_percent`: `number | null` (null-safe when net disbursal `<= 0` or empty schedule; scales multi-month Balloon bullet loans by tenure months).

### `POST /api/LoanApprovalAdd`
- Requires `loan_application_id`, `approval_status_cd` (`1` Approved, `2` Rejected, `3` Revision); `remarks` required on `2`/`3`.
- When `approval_status_cd = 1`: enforces KYC/Re-KYC, Positive inspection (`all_verified = 1`), `project_required`, `is_guarantor_reqd`, `is_mortgage_reqd`, `is_savings_linked_cr`, mandatory eligibility rules, valid Option 22↔8 duration, and `ChkCibil` gate. Persists `repay_type_cd` & `emi_amount`, opens `mst_loan_account`, and generates `trans_loanac_schedule` (syncing `mst_loan_account.Interest_Amount` & `Amount_Receivable`).

---

## 7. Disbursement & Loan Book

### `GET /api/LoanDisbursementPreview`, `POST /api/LoanDisbursementAdd` & `POST /api/LoanDisbursementApprove`
- `LoanDisbursementPreview` includes stage breakdown (`application_charges_total`, `sanction_charges_total`, `disbursement_charges_total`, `waived_charges_total`, `previously_collected_charges_total`) alongside `gross_amount`, `charge_deduction`, `other_deduction`, `net_amount`.
- `payment_mode_cd`: **`1` (Cash), `3` (Bank Transfer + `reference_no`), `4` (S/B Account + active approved `sb_account_id`)**. Mode `2` & `cheque_no` return `422`.
- Voucher posting & S/B transfer linking are atomic within one DB transaction:
  - Modes `1` / `3`: `USP_LOAN_VOUCHER_POST` Payment voucher (`Vou_Type_Cd = 2`, `Trans_Source = 11`).
  - Mode `4`: `USP_LOAN_DISB_POST` Journal voucher (`Vou_Type_Cd = 3`, `Trans_Source = 11`) crediting `Deposit Transfer Clearing` (`111`), plus `LoanDisbursementController` creating savings credit (`Trans_Mode_Cd = 4`, using `disbursement_date` on both Add and Approve) and linking in `trans_financial_transaction_link`.
  - `savings_post_status`: `"posted"` (when auto-approved `status_cd = 1` → savings voucher posted + balance updated immediately) or `"pending_approval"` (when `FinApprv = 1` or maker-checker holds the S/B credit at `status_cd = 2` for finance checker approval; linked S/B credit cannot be rejected via `SavingsTransactionApprove`).
  - **Final tranche rescheduling:** When `is_final = true` closes below sanctioned `loan_amount`, `reschedule_status` reports `"rescheduled"` (updating `mst_loan_account.Loan_Amount`, `Interest_Amount`, `Amount_Receivable`, `Final_Due_Date` and rebuilding `trans_loanac_schedule` so `undisbursed_amount = 0`) or `"blocked_existing_collections"` if collections already exist.

### `GET /api/LoanAccountList`, `GET /api/LoanBookList`, `GET /api/LoanAccountGet` & `GET /api/LoanScheduleList`
- `LoanAccountList`: `member_id` matches both individual applications and JLG `mst_loan_application_bulk` rows; `group_id` matches direct groups, batch `group_id`, and active `mst_member_group` links; returns `batch_id`, `batch_request_id`, `group_id`, `group_name`, `interest_amount`, and `amount_receivable`.
- `LoanBookList`: `bucket` supports `current`, `par`, `npa`, `closed`, `approval_pending`, `par_1_30`, `par_31_60`, `par_61_90`, `npa_90_plus`; resolves batch `group_id`/`group_name`/`batch_id`.
- `LoanScheduleList?loan_account_id={id}&as_on_date={dd/mm/yyyy}`: `principal_paid`, `interest_paid`, `advance_paid`, and `status` (`Paid`, `Partly Paid`, `Due`, `Overdue`, `Upcoming`, `Closed`, `Approval Pending`) are computed strictly as of `as_on_date`.
