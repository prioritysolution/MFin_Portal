> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

# Loan Disbursement

**Ordering:** The disbursement list orders by disbursement, loan account, application, voucher and branch codes. Codes use natural ascending order before pagination; a record ID breaks ties.

Screen: **Disbursement** (`/lms/disbursement`) — full or tranche-wise payout of a sanctioned loan, charge deduction, payment voucher, maker-checker.

Tables: `mst_loan_account_disbursement`, `mst_loan_account`, `mst_loan_application_charge`, `trans_vouchers` / `trans_voucher_details`; mode 4 also writes a savings transaction (existing `SavingsTransaction` logic).

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanDisbursementList` | `GET` | `USP_LOAN_DISBURSEMENT_LIST` |
| `/api/LoanDisbursementPreview` | `GET` | `USP_LOAN_DISBURSEMENT_PREVIEW` |
| `/api/LoanDisbursementAdd` | `POST` | `USP_LOAN_DISBURSEMENT_ADD` |
| `/api/LoanDisbursementApprove` | `POST` | `USP_LOAN_DISBURSEMENT_APPROVE` |

Audit menu: `LoanDisbursement`.

### How it works

- A loan account (opened by `LoanApprovalAdd`) can be paid out in one go or in **tranches**. Each tranche: `net_amount = gross_amount − charge_deduction − other_deduction`.
- **Charges deducted** (`charge_deduction`): pending application charges net of waiver plus the Before / During Disbursement fees. New slab-based loans use the agreed fees, tax, caps and ledger saved at sanction. Fixed disbursement fees apply on the first tranche. Percentage fees apply per tranche to each member's share, allocated proportionally to remaining sanctioned principal. The same rounded shares are used for member principal posting. Legacy loans continue using scheme fees under the existing calculation.
- The tranche that brings the total to the loan amount is always **final**; `is_final = true` closes disbursement earlier (the schedule is then rebuilt on the amount actually disbursed, if no collection exists yet).
- **Maker-checker** (`mst_settings_maker_checker`, Voucher_Type 2 = payment): above the threshold the entry stays **pending** (`approval_status = "pending"`) until a checker calls `LoanDisbursementApprove`. Only one pending disbursement per loan.
- **Voucher posting & fail-fast atomicity**: For cash (`1`) and bank transfer (`3`), `USP_LOAN_VOUCHER_POST` uses the cash/bank contra ledger (`mst_acct_default` `1`/`2` or global setting `101`/`102`). For **Payment mode `4` (S/B Account)**, `USP_LOAN_DISB_POST` posts a Journal voucher (`Vou_Type_Cd = 3`) crediting `Deposit Transfer Clearing` (setting `111`, `SYS-DEP-TRANSFER`), and `LoanDisbursementController::afterApproval()` creates the savings transfer (`Trans_Mode_Cd = 4`), links it in `trans_financial_transaction_link`, posts the savings voucher (`postRequiredVoucher`), and recalculates the savings balance (`balance(..., true)`). If either voucher fails to post, the transaction rolls back cleanly.
- **Mode 2 disabled**: `mst_loan_account_disbursement` has no `Cheque_No` column; `payment_mode_cd = 2` and `cheque_no` writes are rejected (`422`), and `cheque_no` is returned as `null` on list rows.
- The savings link is validated and saved by `USP_LOAN_DISBURSEMENT_LINK_SAVINGS` in the same tenant transaction as disbursement approval and savings entry. Historic savings links cannot safely be inferred and remain null until reconciled.

---

## 1. LoanDisbursementList

```
GET /api/LoanDisbursementList
```

| Query | Type | Description |
|-------|------|-------------|
| `disbursement_id`, `loan_account_id`, `branch_id` | int | |
| `approval` | string | `pending` (waiting for checker) / `approved` |
| `is_final` | bool | |
| `payment_mode_cd` | int | Group 41 |
| `from_date` / `to_date` | date | Disbursement date range |
| `keyword` / `search` | string | Disbursement no, loan account no, application no, member / group name |
| `page` / `per_page` | int | |

### List item

```json
{
  "disbursement_id": 6, "disbursement_no": "DB-000002",
  "loan_account_id": 9, "loan_account_no": "LN-2026-00005",
  "application_id": 13, "application_no": "LA-2026-00001",
  "cust_type_cd": 2, "member_id": 9046, "member_name": "Example Person", "group_id": null, "group_name": null,
  "disbursement_date": "28/10/2026",
  "gross_amount": 18000, "charge_deduction": 0, "other_deduction": 0, "net_amount": 18000,
  "payment_mode_cd": 1, "payment_mode": "Cash",
  "reference_no": null, "cheque_no": null, "sb_account_id": null, "sb_account_no": null,
  "is_final": true, "status": "Final", "approval_status": "Approved",
  "...": "status: Final | Draft (not the last tranche); approval_status: Approved | Pending",
  "voucher_id": 31, "voucher_no": "JV-2026-00007",
  "approved_by": 1, "approved_by_name": "admin",
  "remarks": null, "branch_id": 2, "branch_name": "Salt Lake Branch",
  "created_by": 1, "created_by_name": "Example Person", "created_on": "28/10/2026 13:19:22"
}
```

---

## 2. LoanDisbursementPreview (nothing is saved)

```
GET /api/LoanDisbursementPreview?loan_account_id=9&gross_amount=20000&other_deduction=0
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | Yes | Active loan account |
| `gross_amount` | decimal | No | Default: the whole undisbursed amount |
| `other_deduction` | decimal | No | ≥ 0 |

### Success `200`

```json
{
  "success": true,
  "message": "Preview generated",
  "data": {
    "loan_account_id": 9,
    "loan_amount": 38000,
    "disbursed_amount": 0,
    "undisbursed_amount": 38000,
    "pending_disbursements": 0,
    "gross_amount": 20000,
    "charge_deduction": 2561.21,
    "other_deduction": 0,
    "net_amount": 17438.79,
    "will_be_final": false,
    "charges": [
      { "loan_charge_id": 20, "charge_id": 3, "charge_name": "Stamp Duty", "deduct_during_cd": 2, "deduct_during": "Before Sanction Stage", "source": "application", "charge_amount": 7.6, "tax_amount": 0.01, "waived_amount": 0, "net_amount": 7.61 },
      { "loan_charge_id": null, "charge_id": 8, "charge_name": "test charge", "deduct_during_cd": 4, "deduct_during": "Before Disbursement Stage", "source": "scheme", "charge_amount": 2280, "tax_amount": 273.6, "waived_amount": 0, "net_amount": 2553.6 }
    ]
  }
}
```

When a disbursement is already pending, the message is *Preview generated (a disbursement is waiting for approval)* and `pending_disbursements` > 0 — disable *Save* in that case.

`charges[]` is also included on successful Add and approval responses. Saved tranche amounts and charge details are shown by the server. Detail rows calculated at disbursement for slab-based loans have `source: "slab"`, `member_id` and `slab_id`. Existing application charge rows and legacy scheme rows have null member/slab IDs. A member-specific fee may share a charge ID with another member's fee.

---

## 3. LoanDisbursementAdd

```
POST /api/LoanDisbursementAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | Yes | Active, not fully disbursed, no pending disbursement |
| `disbursement_date` | date | No | Default today; not in the future, not before the loan date or the previous tranche |
| `gross_amount` | decimal | Yes | > 0; total disbursed ≤ loan amount |
| `other_deduction` | decimal | No | ≥ 0 (e.g. insurance); net must stay > 0 |
| `payment_mode_cd` | int | Yes | `1` Cash, `3` Bank transfer, `4` S/B account (`2` Bank cheque disabled) |
| `reference_no` | string | Mode 3 | UTR / NEFT ref, max 20 |
| `sb_account_id` | int | Mode 4 | Open, approved, active savings account (`deposit_type_cd = 1`, `appl_status_cd = 2`, `operational_status_cd = 1`, `closing_date IS NULL`) of the borrower |
| `is_final` | bool | No | Close disbursement with this tranche |
| `remarks` | string | No | Max 200 |

```json
{
  "loan_account_id": 9,
  "disbursement_date": "28/10/2026",
  "gross_amount": 20000,
  "other_deduction": 0,
  "payment_mode_cd": 4,
  "sb_account_id": 17,
  "is_final": false,
  "remarks": "First tranche"
}
```

### Success `201`

`data` = the list item plus:

| Key | Description |
|-----|-------------|
| `approval_status` | `Approved` or `Pending` (waiting for a checker); `rejected` after a checker rejection (the row is gone) |
| `voucher_note` | Why no voucher was posted (ledger not mapped), else `null` |
| `reschedule_amount` | Set when the final tranche changed the principal; the schedule has been rebuilt |
| `reschedule_status` | `rescheduled`, `blocked_existing_collections`, or `not_required` |
| `savings_transaction` | Mode 4 only: the savings credit (`trans_id`, `trans_no`, …), else `null` |
| `savings_post_status` | Mode 4 only: `posted` or `pending_approval` (when `FinApprv = 1` or maker-checker holds S/B credit for approval) |
| `schedule_summary` | When rescheduled: `{ loan_account_id, installments, installment_amount, loan_amount, total_interest, amount_receivable, final_due_date, message }`, else `null` |

```json
{
  "success": true,
  "message": "Loan disbursed",
  "data": {
    "disbursement_id": 5, "disbursement_no": "DB-000001", "loan_account_id": 9, "loan_account_no": "LN-2026-00005",
    "gross_amount": 20000, "charge_deduction": 2561.21, "other_deduction": 0, "net_amount": 17438.79,
    "payment_mode_cd": 4, "payment_mode": "S/B Account", "sb_account_id": 17, "sb_account_no": "SB-2026-00004",
    "is_final": false, "status": "Draft", "approval_status": "Approved",
    "voucher_id": 45, "voucher_no": "JV-2026-00012",
    "voucher_note": null,
    "reschedule_amount": null,
    "savings_transaction": { "trans_id": 112, "trans_no": "SBT-2026-00045", "status_cd": 1, "balance_after": 19438.79, "savings_voucher": { "voucher_id": 46, "voucher_no": "JV-2026-00013" }, "message": "Deposit of 17,438.79 posted" },
    "schedule_summary": null
  }
}
```

When pending, the message is *Disbursement saved and sent for approval*; `savings_transaction` / `schedule_summary` are only produced on approval.

---

## 4. LoanDisbursementApprove (checker)

```
POST /api/LoanDisbursementApprove
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `disbursement_id` | int | Yes | Pending disbursement |
| `approve` | bool | No | Default `true`. `false` = reject (the pending row is deleted; audit keeps it) |
| `remarks` | string | Reject: Yes | Max 200 |

```json
{ "disbursement_id": 5, "approve": true }
```

The approver needs a checker role (`Checker_Role_Id` of the maker-checker rule) or an admin role; with dual authorisation the maker cannot approve their own entry.

### Success `200`

Same shape as Add; message *Disbursement approved* or *Disbursement DB-000001 rejected* (on reject `data` only has `disbursement_id`, `approval_status: "rejected"`, `voucher_note`, `reschedule_amount`).

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Loan account / disbursement not found |
| `422` | Validation (incl. cheque / reference / savings account missing for the mode); account not active; loan fully disbursed; a disbursement is already pending; date in the future / before the loan date / before the previous tranche; gross above the undisbursed amount; net amount not > 0 after charges; savings account not an open account of the borrower; already approved; rejection without reason; approver without checker rights / maker approving own entry |
