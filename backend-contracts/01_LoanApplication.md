# Loan Application APIs

**Ordering:** LoanApplicationList orders by application, loan account, scheme, branch and field-officer codes. Codes use natural ascending order before pagination; a record ID breaks ties.

Screens: **Borrower KYC Registry** (`/customer-kyc`), **LOS Applications** (`/los/applications`), **Application Tracking** (`/los/tracking`), **Credit Assessment** (`/los/credit-assessment`).

Tables: `mst_loan_application`, `mst_loan_application_household`, `mst_loan_application_bulk` (JLG members), plus the child tables in [02_LoanApplicationChildren.md](02_LoanApplicationChildren.md).

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanBorrowerLookup` | `GET` | `USP_LOAN_BORROWER_LOOKUP` |
| `/api/AgentLoanBorrowerLookup` | `GET` | `USP_LOAN_BORROWER_LOOKUP` (branch-scoped field agent) |
| `/api/LoanApplicationList` | `GET` | `USP_LOAN_APPLICATION_LIST` |
| `/api/LoanApplicationGet` | `GET` | `USP_LOAN_APPLICATION_LIST` + `USP_LOAN_APPL_HOUSEHOLD_LIST` + child lists |
| `/api/LoanApplicationQuote` | `POST` | `USP_LOAN_APPLICATION_QUOTE` (side-effect-free pre-save quote) |
| `/api/LoanApplicationAdd` | `POST` | `USP_LOAN_APPLICATION_ADD_EDIT` (ADD) |
| `/api/LoanApplicationBulkAdd` | `POST` | Legacy: `USP_LOAN_APPLICATION_ADD_EDIT` + `MEMBER_*`; `member_terms_mode: "member"`: `USP_LOAN_APPLICATION_BATCH` + per-member `ADD` |
| `/api/LoanApplicationBatchGet` | `GET` | `USP_LOAN_APPLICATION_BATCH` (GET) |
| `/api/LoanApplicationEdit` | `POST` | `USP_LOAN_APPLICATION_ADD_EDIT` (EDIT) (+ member procedures for group loans) |
| `/api/LoanApplicationStatus` | `POST` | `USP_LOAN_APPLICATION_STATUS` |
| `/api/LoanApplicationTimeline` | `GET` | `USP_LOAN_APPLICATION_TIMELINE` |
| `/api/LoanEligibilityCheck` | `GET` | `USP_LOAN_ELIGIBILITY_CHECK` |
| `/api/LoanCreditAssessmentList` | `GET` | `USP_AUDIT_LOG_LIST` (`LoanCreditAssessment`) |
| `/api/LoanCreditAssessmentAdd` | `POST` | `USP_LOAN_ELIGIBILITY_CHECK` + `USP_AUDIT_LOG_INSERT` |

Audit menu: `LoanApplication`.

### Business rules

**Borrower**
- Individual (`cust_type_cd = 2`): `cust_id_primary` is a `Member_Id`. The member must be active (`Current_Status_Cd = 1`) with **verified KYC**. Joint applicants (optional) must be active, different from the borrower and from each other.
- Group / JLG (`cust_type_cd = 1`): `cust_id_primary` is the `Group_Id` (active group). Members are sent as a list (`LoanApplicationBulkAdd`); every member must be an **active member of that group** with verified KYC. Joint applicants are not allowed.
- A borrower cannot have another pending application (Submitted / Resubmission without a loan account).

**Scheme and amount**
- The scheme must be active. The applied amount must fall inside an active `mst_loan_scheme_slab` range and the tenure cannot exceed the slab's max duration (checked per member for group loans).
- Active **mandatory** `mst_loan_eligibility_parameter` rules must pass (age, income, membership days …). Non-mandatory rules are reported by `LoanEligibilityCheck` only.
- `loan_cycle` = the borrower's previous loans + 1 (set by the server).
- `application_no` comes from code series `loan_application` (`LA-2026-00001`).
- New applications attach application-stage charges (`Deduct_During_Cd = 1`) from the active slab for the requested amount on the application date. A new group application uses `LoanApplicationBulkAdd` with member amounts. Each member's fee and tax are calculated separately and aggregated by charge ID in the existing `charges[]` and summary. Applications created before the cutover continue using scheme charges.

**Field officer / branch**
- `branch_id` defaults to the borrower's (member / group) branch and, when sent, must be that branch. `fo_id` (optional) must be an active staff member of the branch.
- A failed mandatory rule returns `422` *Eligibility check failed: &lt;rule&gt;*.

**Editing**
- Only Submitted (1) / Resubmission (4) applications **without a loan account** can be edited. Editing a Resubmission sends it back to Submitted. Customer type cannot change.

**Status**
- `LoanApplicationStatus` handles reject (3), send back for resubmission (4) and resubmit (4 → 1). Remarks are required to reject / send back. Approval is done by `LoanApprovalAdd` (see [03](03_LoanVerificationApproval.md)).

---

## 1. LoanBorrowerLookup

Borrowers that can apply for a loan (borrower picker in the application modal).

```
GET /api/LoanBorrowerLookup
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `keyword` / `search` | string | No | Name, ref code, mobile |
| `branch_id` | int | No | Member branch |
| `group_id` | int | No | Active members of this group |
| `center_id` | int | No | Members of groups in this centre |
| `cust_type_cd` | int | No | `1` members in a group / `2` any member |
| `eligible_only` | bool | No | Default `true`: only members with **verified KYC** and **no overdue** on an active loan. `false` returns all active members (use `kyc_verified`, `overdue_amount`, `pending_application_no` to show warnings). |
| `page` / `per_page` | int | No | Pagination |

```bash
curl -X GET "http://116.193.129.229:8080/api/LoanBorrowerLookup?keyword=gita&branch_id=2" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json"
```

### Success `200`

```json
{
  "success": true,
  "message": "Borrowers retrieved successfully",
  "data": [
    {
      "member_id": 9043, "ref_code": "CUST-2026-0006", "member_name": "DA", "mobile_no": "8567345242",
      "group_id": 2, "group_name": "Group A", "center_id": null, "center_name": null,
      "branch_id": 1, "branch_name": "Head Office", "fo_id": null, "fo_name": null,
      "date_of_birth": "07/10/1972", "joining_date": "09/10/2026",
      "monthly_income": 25000.00, "monthly_expense": 12000.00,
      "bank_name": null, "bank_account_no": null, "ifsc_code": null,
      "active_loan_count": 0, "loan_cycle": 1, "pending_application_no": null,
      "overdue_amount": 0, "kyc_verified": true
    }
  ],
  "meta": { "total": 1, "page": 1, "per_page": 50, "last_page": 1, "has_more": false }
}
```

---

## 2. LoanApplicationList

```
GET /api/LoanApplicationList
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination |
| `keyword` / `search` | string | No | Application no, member / group name or ref code, mobile |
| `stage` | string | No | `field_verification`, `approval` (alias `assessment`), `sanctioned`, `disbursed`, `rejected` |
| `application_id` | int | No | Exact id |
| `scheme_id`, `branch_id`, `fo_id` | int | No | Filters |
| `cust_type_cd` | int | No | `1` Group / `2` Individual |
| `appl_status_cd` | int | No | Group 37 |
| `member_id` | int | No | Individual loans of the member (primary / joint) and group loans where they are a member |
| `group_id` | int | No | Group loans of the group |
| `from_date` / `to_date` | date | No | Application date range |

Credit Assessment list → `?stage=assessment`. Tracking list → same endpoint, columns `application_no, member_name, branch_name, application_date, current_owner, stage`.

### Success `200`

```json
{
  "success": true,
  "message": "Loan applications retrieved successfully",
  "data": [
    {
      "application_id": 13,
      "application_no": "LA-2026-00001",
      "application_date": "28/10/2026",
      "cust_type_cd": 2, "cust_type": "Individual",
      "cust_id_primary": 9046, "member_name": "M2", "member_ref_code": "CUST-2026-0009", "mobile_no": "9000000000",
      "group_id": null,
      "cust_id_joint1": null, "joint1_name": null, "cust_id_joint2": null, "joint2_name": null,
      "scheme_id": 9, "scheme_code": "LS-0001", "scheme_name": "test 1",
      "purpose_id": null, "member_purposes": null, "purpose": null,
      "loan_cycle": 1,
      "appl_amount": 38000, "appl_tenure": 12,
      "repay_duration_cd": 4, "repay_duration": "Monthly",
      "beneficiary_name": null, "bank_account_no": null, "ifsc_code": null,
      "guarantor_name": "FDSA", "guarantor_count": 1,
      "mortgage_summary": "Certificates: Gold chain 20g", "collateral_summary": "Certificates: Gold chain 20g", "mortgage_count": 1,
      "freeze_count": 0,
      "charges_count": 2, "charges_total": 2561.21, "charges_pending": 0,
      "member_count": 0,
      "sanctioned_amount": 38000,
      "loan_account_id": 9, "loan_account_no": "LN-2026-00005",
      "disbursed_amount": 38000, "principal_outstanding": 35086.16,
      "ln_status_cd": 1,
      "due_amount": 0, "collected_amount": 3483.84,
      "appl_status_cd": 2, "appl_status": "Apporved",
      "stage": "disbursed", "current_owner": "Branch manager",
      "remarks": "edited",
      "branch_id": 2, "branch_code": "BR0002", "branch_name": "Salt Lake Branch",
      "fo_id": 2, "fo_code": "FO-002", "fo_name": "Anita Desai",
      "created_by": 1, "created_by_name": "admin", "created_at": "28/10/2026 13:19:22",
      "modified_by": 1, "modified_by_name": "admin", "modified_at": "28/10/2026 13:19:22"
    }
  ],
  "meta": {
    "total": 1, "page": 1, "per_page": 50, "last_page": 1, "has_more": false,
    "summary": {
      "total_count": 1, "field_verification_count": 0, "approval_count": 0, "sanctioned_count": 0,
      "disbursed_count": 1, "rejected_count": 0, "total_requested": 38000, "total_sanctioned": 38000
    }
  }
}
```

- `meta.summary` counts every stage over the other filters (ignores `stage`) — use it for the page-header tabs / KPIs.
- `purpose` = `purpose_name` (individual applications) else `member_purposes` (JLG group loans); `collateral_summary` = mortgage summary.
- `bank_account_no` is masked (`******7890`) on list responses, audit logs, and non-admin/non-head-office detail responses.
- Supported Option-22 schedule ↔ Option-8 repayment duration pairs: `1↔1` Daily, `2↔2` Weekly, `3↔4` Monthly, `4↔4` Balloon.
- Household income/expense assessment (`household`) is supported on individual applications (`cust_type_cd = 2` on `LoanApplicationAdd` / `LoanApplicationEdit`, and per-member `members[].household` on `LoanApplicationBulkAdd` with `member_terms_mode: "member"`), persisted 1-to-1 in `mst_loan_application_household` via `Loan_Application_Id`. Only the 9 exact schema columns are accepted; extra itemized keys are rejected with `422`.

---

## 3. LoanApplicationGet

Full record for the application drawer.

```
GET /api/LoanApplicationGet?application_id=13
```

Returns the list item above plus:

| Key | Content |
|-----|---------|
| `household` | Household income/expense record from `mst_loan_application_household` (`id`, `loan_application_id`, `family_member`, `earning_member`, `monthly_income`, `agri_income`, `business_income`, `other_income`, `total_monthly_income`, `monthly_expenses`, `existing_loan_emi`, `proposed_loan_emi`) or `null` |
| `charges[]` | Application charges (see 02) |
| `guarantors[]` | Guarantors |
| `mortgages[]` | Mortgages / collateral |
| `project` | Project object or `null` |
| `deposit_freezes[]` | Deposit freezes |
| `members[]` | JLG members (`customer_id, member_name, ref_code, mobile_no, member_role, requested_amount, loan_purpose, monthly_income, monthly_expense, existing_loan_obligation, sanction_amount, disb_amount, appl_status`) |
| `inspections[]` | Field verifications (see 03) |
| `approvals[]` | Committee decisions (see 03) |

`404` when the application does not exist.

---

## 4. LoanApplicationAdd — individual loan

```
POST /api/LoanApplicationAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `application_date` | date | No | `DD/MM/YYYY`; defaults to today and cannot be in the future |
| `cust_type_cd` | int | Yes | `2` Individual (`1` Group is allowed here only without members — use BulkAdd for JLG) |
| `cust_id_primary` | int | Yes | Member id (individual) / group id (group) |
| `cust_id_joint1`, `cust_id_joint2` | int | No | Joint applicants (individual only) |
| `scheme_id` | int | Yes | Active loan scheme |
| `purpose_id` | int | No | Active loan purpose ID (`mst_loan_purpose`) |
| `appl_amount` | decimal | Yes | > 0, inside the scheme slab (whole-rupee band `[Min_Amount, Max_Amount]`) |
| `appl_tenure` | int | Yes | Number of installments, ≤ slab max duration |
| `repay_duration_cd` | int | Yes | Group 8 paired with scheme's `repay_schedule_cd` (`1→1`, `2→2`, `3→4`, `4→4`) |
| `payment_mode_cd` | int | No | `1` Cash (clears bank/SB fields), `3` Bank Transfer (requires `beneficiary_name`, `bank_account_no`, uppercase `ifsc_code`), `4` S/B Account (requires open approved borrower `sb_account_id`) |
| `beneficiary_name` | string | Mode 3 | Max 150 |
| `bank_name` | string | No | Max 50 |
| `bank_account_no` | string | Mode 3 | Max 40 |
| `ifsc_code` | string | Mode 3 | 11-char regex `^[A-Z]{4}0[A-Z0-9]{6}$` |
| `sb_account_id` | int | Mode 4 | Borrower's active open savings account ID |
| `prev_account_id` | int | No | Previous borrower loan account ID |
| `prev_outs_amt` | decimal | No | Previous loan outstanding amount |
| `fo_id` | int | No | Active staff of the branch |
| `branch_id` | int | No | Default (and must be) the borrower's branch |
| `remarks` | string | No | Max 500 |
| `household` | object | No | Individual (`cust_type_cd = 2`) only; rejected (`422`) on `cust_type_cd = 1`. At least one of the 9 schema fields below must be non-null when sent (empty `{}` or unsupported itemized keys return `422`). |
| `household.family_member` | int | No | `0..127` (`tinyint`) |
| `household.earning_member` | int | No | `0..127` (`tinyint`); must be `<= household.family_member` when both are provided |
| `household.monthly_income` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals |
| `household.agri_income` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals |
| `household.business_income` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals |
| `household.other_income` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals |
| `household.monthly_expenses` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals |
| `household.existing_loan_emi` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals |
| `household.proposed_loan_emi` | decimal | No | `0..999999.99` (`decimal(8,2)`), max 2 decimals; if omitted, auto-populated with monthly equivalent EMI (`EMI * periods_per_year / 12`, when `<= 999999.99`) |

> **Strict Household Schema:** `mst_loan_application_household` has **only** the 9 writable fields above. Itemized breakdown fields such as `applicant_income`, `spouse_income`, `other_family_income`, `dependents`, `food_expense`, `house_rent`, `education_expense`, `medical_expense`, `utilities_expense`, or `transport_expense` do not exist in the schema and are rejected with HTTP `422`.

```json
{
  "application_date": "28/10/2026",
  "cust_type_cd": 2,
  "cust_id_primary": 9046,
  "scheme_id": 9,
  "appl_amount": 40000,
  "appl_tenure": 12,
  "repay_duration_cd": 4,
  "beneficiary_name": "Anjali Chakraborty",
  "bank_account_no": "118902",
  "ifsc_code": "PUNB0000001",
  "fo_id": 2,
  "branch_id": 2,
  "remarks": "Dairy livestock purchase",
  "household": {
    "family_member": 4,
    "earning_member": 2,
    "monthly_income": 20000,
    "agri_income": 5000,
    "business_income": 3000,
    "other_income": 0,
    "monthly_expenses": 12000,
    "existing_loan_emi": 1500
  }
}
```

### Success `201`

Message *Loan application submitted successfully*; `data` = the full application object (same as `LoanApplicationGet`), stage `field_verification`.

---

## 5. LoanApplicationBulkAdd — JLG group loan

```
POST /api/LoanApplicationBulkAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `member_terms_mode` | string | No | `legacy` (default, one group app with `mst_loan_application_bulk`) or `member` (requires UUID `request_id`; creates one individual app per member linked via `Batch_Id` inside `USP_LOAN_APPLICATION_BATCH`) |
| `request_id` | uuid | `member` mode | Required idempotency key for `member_terms_mode = "member"`; identical replay returns `200` with `replayed: true`, different payload returns `409` |
| `group_id` | int | Yes | Active group (`legacy`: `cust_id_primary`, `cust_type_cd = 1`; `member` mode: stored on batch header when `GrpIndvLn = 1`) |
| `center_id` | int | No | Informational (filter the group picker with `GroupList?center_id=`) |
| `application_date`, `scheme_id`, `purpose_id`, `appl_tenure`, `repay_duration_cd`, `payment_mode_cd`, `fo_id`, `branch_id`, `remarks`, `beneficiary_name`, `bank_name`, `bank_account_no`, `ifsc_code`, `sb_account_id` | | | Header defaults (`scheme_id`, `appl_tenure`, `repay_duration_cd` required). In `member` mode, members can override `purpose_id`, `appl_tenure`, `repay_duration_cd`, `payment_mode_cd`, bank/S/B fields, `prev_account_id`, `prev_outs_amt`, and `remarks`. |
| `members` | array | Yes | At least one; a member only once |
| `members[].customer_id` | int | Yes | Active member of the group, KYC verified |
| `members[].requested_amount` | decimal | Yes | > 0, inside the slab |
| `members[].loan_purpose` | string | Legacy only | Max 100; prohibited in member mode |
| `members[].monthly_income` / `monthly_expense` / `existing_loan_obligation` | decimal | Legacy only | Member mode prohibits these; use `members[].household` in member mode |
| `members[].household` | object | Member mode only | Same 9-field schema as `LoanApplicationAdd` `household`; included in the `request_id` SHA-256 payload hash (prohibited in `legacy` mode; header `household` is prohibited in both modes) |

```json
{
  "application_date": "28/10/2026",
  "center_id": 1,
  "group_id": 1,
  "scheme_id": 9,
  "appl_tenure": 12,
  "repay_duration_cd": 4,
  "fo_id": 2,
  "branch_id": 2,
  "members": [
    { "customer_id": 9045, "requested_amount": 20000, "loan_purpose": "Dairy", "monthly_income": 25000, "monthly_expense": 12000, "existing_loan_obligation": 0 },
    { "customer_id": 9041, "requested_amount": 15000, "loan_purpose": "Grocery" }
  ]
}
```

`member_terms_mode` defaults to `legacy`. The `member` mode requires `request_id` and supports per-member `purpose_id`, tenure, repayment duration, payment instructions, previous loan, `household` (9 schema fields), and remarks. Calculated terms (`slab_id`, `interest_rate`, `installment_amount`, `total_interest`, `total_repayment`, `tenure_unit_cd`) and header `household` remain prohibited. Individual applications support `payment_mode_cd` with the mode-specific instructions above and `household`.

### Success `201`

`appl_amount` = sum of the members' requested amounts. Returns the full application with `members[]` and `total_amount`:

```json
{
  "success": true,
  "message": "Loan application submitted successfully",
  "data": { "application_id": 14, "application_no": "LA-2026-00002", "cust_type_cd": 1, "appl_amount": 35000, "member_count": 2, "total_amount": 35000, "members": [ { "customer_id": 9045, "member_name": "M1", "requested_amount": 20000, "loan_purpose": "Dairy" } ], "...": "same shape as LoanApplicationGet" }
}
```

---

## 6. LoanApplicationEdit

```
POST /api/LoanApplicationEdit
```

`application_id` (required) plus any Add field. Fields left out keep their current value; send `null` to clear an optional field.

- **Household (`cust_type_cd = 2` only):**
  - Omit `household` → existing `mst_loan_application_household` row is preserved unchanged.
  - Send `household: { ... }` → partial merge with existing household fields (create if none exists). If loan terms (`scheme_id`, `appl_amount`, `appl_tenure`, `repay_duration_cd`, `application_date`) changed and `proposed_loan_emi` is omitted, `proposed_loan_emi` is recalculated automatically.
  - Send `household: null` → deletes any existing `mst_loan_application_household` row for the application.
- Group loans: send `members[]` (same shape as BulkAdd) to **replace** the member list; `appl_amount` is recalculated. `group_id` may be sent to change the group. `household` is not allowed on group applications (`422`).
- Allowed only for Submitted / Resubmission applications without a loan account.

```json
{ "application_id": 13, "appl_amount": 38000, "remarks": "Amount reduced after visit" }
```

```json
{ "application_id": 14, "members": [ { "customer_id": 9045, "requested_amount": 25000 } ] }
```

### Success `200`

Returns the full updated application.

---

## 7. LoanApplicationStatus

```
POST /api/LoanApplicationStatus
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `application_id` | int | Yes | |
| `appl_status_cd` | int | Yes | `3` Reject, `4` Send back for resubmission, `1` Resubmit (only from 4) |
| `remarks` | string | 3 / 4: Yes | Max 500 |

```json
{ "application_id": 14, "appl_status_cd": 3, "remarks": "Group dissolved" }
```

### Success `200`

Returns the application list item; message e.g. *Application status changed to Rejected*.

---

## 7A. LoanApplicationQuote *(Pre-Save Estimate)*

```
POST /api/LoanApplicationQuote
```

Side-effect-free calculation of interest, fees, APR, and installment schedule preview without creating or modifying an application.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `scheme_id` | int | Yes | Active loan scheme |
| `application_date` | date | No | `DD/MM/YYYY`; defaults to today, cannot be future |
| `appl_amount` | decimal | Yes | `> 0`, max `9999999999.99`, within active scheme slab |
| `appl_tenure` | int | Yes | `1..600`, `<= slab_max_duration` |
| `repay_duration_cd` | int | Yes | Group 8 paired with scheme's `repay_schedule_cd` (`1↔1`, `2↔2`, `3↔4`, `4↔4`) |
| `purpose_id` | int | No | Active loan purpose |
| `member_id` | int | No | Used to return `savings_balance` when savings-linked |

Returns `200` with quote header fields (`scheme_id`, `slab_id`, `interest_rate`, `principal_amount`, `tenure`, `installment_amount`, `final_installment_amount`, `total_interest`, `total_repayable`, `application_charges_total`, `sanction_charges_total`, `disbursement_charges_total`, `total_charges`, `net_disbursal_amount`, `apr_percent`, `first_due_date`, `final_due_date`, `schedule_installment_count`, `schedule_expected_count`, `schedule_complete`, `schedule_kind`, `schedule_frequency_basis`, `holiday_shift_policy`, `fee_reconciliation_basis`) plus `fees[]` and `schedule_preview[]`.

---

## 7B. LoanApplicationBatchGet *(Member-Mode Batch Recovery)*

```
GET /api/LoanApplicationBatchGet?request_id={uuid}
GET /api/LoanApplicationBatchGet?batch_id={id}
```

Read-only recovery for `member_terms_mode: "member"` batches (at least one of UUID `request_id` or positive `batch_id` required; optional `branch_id` scoped to caller branch for non-head/non-admin users). Returns `200` with batch metadata (`batch_id`, `request_id`, `payload_hash`, `batch_date`, `group_id`, `group_name`, `branch_id`, `application_count`, `total_appl_amount`, `recovery_status`: `"completed"` | `"empty"`) and `applications[]`, or `404` if not found (or `request_id` and `batch_id` do not match).

---

## 8. LoanApplicationTimeline

```
GET /api/LoanApplicationTimeline?application_id=13
```

Ordered events built from the application, inspections, approvals, loan account, disbursements and closure.

```json
{
  "success": true,
  "message": "Application timeline retrieved successfully",
  "data": [
    { "seq": 1, "stage": "submitted", "date": "28/10/2026 13:19:22", "by": "admin (FO: Anita Desai)", "result": null, "amount": 40000, "ref_no": "LA-2026-00001", "remarks": null },
    { "seq": 2, "stage": "field_verification", "date": "28/10/2026 13:19:22", "by": "Anita Desai", "result": "Positive", "amount": 38000, "ref_no": null, "remarks": "house + stock seen" },
    { "seq": 3, "stage": "sanctioned", "date": "28/10/2026 13:19:22", "by": "admin", "result": "Approved", "amount": 38000, "ref_no": null, "remarks": "ok" },
    { "seq": 4, "stage": "account_opened", "date": "28/10/2026 13:19:22", "by": "admin", "result": "Active", "amount": 38000, "ref_no": "LN-2026-00005", "remarks": null },
    { "seq": 5, "stage": "disbursed", "date": "28/10/2026 13:19:22", "by": "admin", "result": "Final", "amount": 35438.79, "ref_no": "DB-000001", "remarks": null },
    { "seq": 6, "stage": "closed", "date": "28/10/2026 13:19:23", "by": "admin", "result": "Closed", "amount": 33612.45, "ref_no": "LC-0000004", "remarks": null }
  ]
}
```

Stages: `submitted`, `field_verification`, `credit_assessment`, `sanctioned` / `rejected` / `revision`, `account_opened`, `disbursement_pending` / `disbursed`, `closed` / `approval_pending`. `404` when the application does not exist.

Also available for batch recovery and independent assessment events:
- `GET /api/LoanApplicationBatchGet?request_id={uuid}` or `?batch_id={id}` (recovers member-mode batch header + applications).
- `POST /api/LoanCreditAssessmentAdd` & `GET /api/LoanCreditAssessmentList?application_id={id}` (persists/lists recommendation & live eligibility snapshot in `trans_audit_log`; `internal_score` remains `null` without a scoring table).

---

## 9. LoanEligibilityCheck — Credit Assessment

Runs every active eligibility parameter against the borrower (each member for group loans) and computes FOIR.

```
GET /api/LoanEligibilityCheck?application_id=13
```

```json
{
  "success": true,
  "message": "Eligibility evaluated",
  "data": {
    "application_id": 13,
    "cust_type_cd": 2,
    "all_mandatory_passed": true,
    "not_evaluated_count": 0,
    "income_basis": "household_monthly_income",
    "monthly_income": 28000,
    "internal_monthly_debt": 0,
    "external_monthly_debt": 1500,
    "existing_obligation": 1500,
    "proposed_monthly_installment": 3340.8,
    "interest_rate": 10,
    "foir_percent": 17.29,
    "max_eligible_amount": null,
    "outstanding_principal": 0,
    "overdue_amount": 0,
    "max_dpd": 0,
    "active_loan_count": 0,
    "closed_loan_count": 0,
    "loan_cycle": 1,
    "savings_linked_required": false,
    "savings_balance": 0,
    "required_savings": 0,
    "savings_link_passed": true,
    "chk_cibil_enabled": true,
    "bureau_verification_status": "unavailable",
    "internal_score": null,
    "score_status": "unavailable",
    "failure_reasons": null,
    "checks": [
      { "member_id": 9046, "member_name": "M2", "param_id": 1, "parameter_name": "Customer Age", "rule": "Customer Age > 18 Year", "actual_value": "36", "passed": true, "is_mandatory": true },
      { "member_id": 9046, "member_name": "M2", "param_id": 4, "parameter_name": "Monthly Income", "rule": "Monthly Income > 25000", "actual_value": "28000.00", "passed": true, "is_mandatory": true }
    ]
  }
}
```

- `income_basis`: `"household_monthly_income"` when `mst_loan_application_household` has any non-null income stream (`monthly_income + agri_income + business_income + other_income`), `"member_monthly_income"` when falling back to `mst_member.Monthly_Income`, or `"bulk_member_monthly_income"` for group applications (`cust_type_cd = 1`). `external_monthly_debt` reads `mst_loan_application_household.Existing_Loan_EMI` for individual applications.
- `foir_percent` = (existing monthly obligation + proposed monthly installment) / monthly income × 100 (`null` when `monthly_income <= 0`).
- `max_eligible_amount` is `null` because Basundhara has no configured FOIR ceiling setting.
- `passed: null` = missing required data; mandatory rules with `passed: null` fail `all_mandatory_passed`.
- `chk_cibil_enabled: true` with `bureau_verification_status: "unavailable"` indicates no CIBIL table/integration exists yet.
- `internal_score` is `null` (`score_status: "unavailable"`).

---

## 10. LoanCreditAssessmentList & LoanCreditAssessmentAdd

```
GET /api/LoanCreditAssessmentList?application_id=13&page=1&per_page=50
POST /api/LoanCreditAssessmentAdd
```

- `POST /api/LoanCreditAssessmentAdd` (`/los/applications` edit permission): evaluates live `USP_LOAN_ELIGIBILITY_CHECK` and records an immutable recommendation event into `trans_audit_log` (menu `LoanCreditAssessment`), surfaced in `LoanApplicationTimeline` (`stage: "credit_assessment"`).
  - Body: `application_id` (required int), `recommendation_cd` (required: `approve` | `conditional` | `revision` | `reject`), `recommended_amount` (nullable decimal `<= appl_amount`), `recommended_tenure` (nullable int `1..600`), `assessment_notes` (required string, max 1000), `conditions` (nullable string[], max 20 items, each max 250).
  - Returns `201` with `audit_id`, `assessment_ref`, `internal_score: null`, `score_status: "unavailable"`, `bureau_verification_status`, `sanction_blocked_by_cibil`, and `eligibility_snapshot`.
- `GET /api/LoanCreditAssessmentList` (`/los/applications` read permission): returns paginated persisted assessment events for `application_id`.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Application, borrower, member, group or scheme not found |
| `422` | Validation; borrower / group / member inactive; KYC not verified; member not in the group; pending application exists; amount outside slab / tenure above slab max; mandatory eligibility rule failed; FO not active in branch; editing a non-Submitted application or one with a loan account; customer type change; remarks missing on reject / send back |


## A1: member-batch edit and purpose contract

Member-mode batch submissions create one individual application per member. To edit one, call `POST /api/LoanApplicationEdit` with its `application_id` and the individual fields to change; omit `members`, `group_id` and `member_terms_mode`. The application ID and batch relationship are preserved, and the existing member must still belong to the batch group. Changing the primary borrower or switching its batch is rejected. Adding or removing batch members after submission has no supported batch-edit contract. Use `LoanApplicationBatchGet` to recover identities; the original `request_id` and payload remain the idempotency record, not an edit endpoint.

For member mode use `members[].purpose_id` for each member's purpose and `members[].household` (the 9-field object backed by `mst_loan_application_household`) for household assessment. `loan_purpose`, `monthly_income`, `monthly_expense` and `existing_loan_obligation` in a member-mode item are rejected because member mode creates individual applications (`mst_loan_application` + `mst_loan_application_household`); those legacy flat fields remain available only to the legacy group-members (`mst_loan_application_bulk`) workflow. A loan cycle is calculated by the application routine from distinct existing loan accounts, excluding the application being edited. New applications use status 1 (Submitted).
