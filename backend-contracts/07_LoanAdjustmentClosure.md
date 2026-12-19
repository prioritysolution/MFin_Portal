> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

# Loan Adjustments (Waiver / Capitalization) & Closure

**Ordering:** The adjustment list orders by adjustment, loan account, voucher and branch codes; the closure list orders by loan account number. Codes use natural ascending order before pagination; a record ID breaks ties.

Screens: **Adjustments** (`/lms/adjustments`), **Loan Closure** (`/lms/closure`, pre-closure / foreclosure with settlement quote).

Tables: adjustments are stored as `trans_loan_collection` rows with `Payment_Mode_Cd = 5` (Adjustment) — there is no separate adjustment table; `trans_loanac_schedule` (waived columns), `mst_loan_account`, `trans_vouchers`. Closure also updates guarantors / mortgages / deposit freezes and closes the account through the existing `USP_LOAN_ACCOUNT_STATUS`.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanAdjustmentList` | `GET` | `USP_LOAN_ADJUSTMENT_LIST` |
| `/api/LoanAdjustmentAdd` | `POST` | `USP_LOAN_ADJUSTMENT_ADD` |
| `/api/LoanClosurePreview` | `GET` | `USP_LOAN_CLOSURE_PREVIEW` |
| `/api/LoanClosureAdd` | `POST` | `USP_LOAN_CLOSURE_ADD` → `USP_LOAN_ACCOUNT_STATUS` (status 2 Closed) |
| `/api/LoanClosureList` | `GET` | `USP_LOAN_CLOSURE_LIST` |

Audit menus: `LoanAdjustment`, `LoanClosure`.

---

## 1. LoanAdjustmentList

| Query | Type | Description |
|-------|------|-------------|
| `adjustment_id`, `loan_account_id`, `branch_id` | int | |
| `adjustment_type_cd` | int | `1` Waiver, `2` Capitalization |
| `from_date` / `to_date` | date | Effective date range |
| `keyword` / `search`, `page` / `per_page` | | |

### List item

```json
{
  "adjustment_id": 44, "adjustment_no": "ADJ-000001",
  "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "member_name": "Example Person",
  "adjustment_type_cd": 1, "adjustment_type": "Waiver", "component": "penalty",
  "amount": 50, "effective_date": "28/10/2026", "reason": "Festival relief",
  "outs_principal": 35086.16,
  "voucher_id": null, "voucher_no": null,
  "tr_status_cd": 2, "tr_status": "Approved",
  "branch_id": 2, "branch_name": "Salt Lake Branch",
  "created_by": 1, "created_by_name": "Example Person", "created_at": "28/10/2026 13:19:22"
}
```

---

## 2. LoanAdjustmentAdd

```
POST /api/LoanAdjustmentAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | Yes | Active, disbursed, no pending collection |
| `adjustment_type_cd` | int | Yes | `1` Waiver, `2` Capitalization (`3` Correction is rejected — see below) |
| `component` | string | Type 1 | `principal`, `interest` or `penalty` |
| `amount` | decimal | Yes | > 0, within the limit below |
| `effective_date` | date | No | Default today; ≤ today, ≥ first disbursement |
| `reason` | string | Yes | Max 250 |

| Type / component | Limit and effect |
|------------------|------------------|
| Waiver – `penalty` | ≤ penalty due on the effective date; recorded as penalty settled by adjustment |
| Waiver – `interest` | ≤ unpaid scheduled interest; waived on the oldest unpaid installments first |
| Waiver – `principal` | ≤ unpaid scheduled principal and ≤ outstanding; waived oldest first, outstanding reduced |
| Capitalization | ≤ overdue interest on the effective date; that interest is waived on the overdue installments and added to the principal of the last installment (outstanding increases) |

Journal voucher (when ledgers are mapped): waiver = Dr waiver expense ledger (setting 105) / Cr loan, interest or penalty ledger; capitalization = Dr loan ledger / Cr interest ledger.

**Correction (type 3)** is not supported because there is no adjustment table: the API returns `422` *Correction adjustments are not supported (no adjustment table); reverse the collection and enter it again* → use `LoanCollectionReverse` and re-enter the collection.

```json
{
  "loan_account_id": 9,
  "adjustment_type_cd": 1,
  "component": "penalty",
  "amount": 50,
  "effective_date": "28/10/2026",
  "reason": "Festival relief"
}
```

### Success `201`

`data` = list item + `voucher_note`.

---

## 3. LoanClosurePreview — settlement quote (nothing is saved)

```
GET /api/LoanClosurePreview?loan_account_id=9&closure_date=28/10/2026
```

| Query | Type | Required |
|-------|------|----------|
| `loan_account_id` | int | Yes (active loan) |
| `closure_date` | date | No (default today; not in the future) |

```json
{
  "success": true,
  "message": "Closure preview generated",
  "data": {
    "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "member_name": "Example Person",
    "closure_date": "28/10/2026",
    "principal_outstanding": 35086.16,
    "interest_due": 0,
    "interest_accrued": 0,
    "interest_till_date": 0,
    "penalty_due": 0,
    "pending_charges": 0,
    "rebate": 0,
    "settlement_amount": 35086.16,
    "can_close": true,
    "linked_deposit_freezes": [
      { "freeze_id": 3, "freeze_reference_no": "DF-000001", "deposit_account_id": 17, "deposit_account_no": "SB-2026-00004", "freeze_type_cd": 2, "freeze_type": "Partial", "freeze_amount": 2000, "freeze_date": "28/10/2026 13:19:22" }
    ],
    "linked_mortgages": [
      { "mortgage_id": 2, "mortgage_no": "MG-00001", "collateral_type_cd": 4, "collateral_type": "Jewellery", "mortgage_description": "Gold chain 20g", "market_value": 85000 }
    ],
    "linked_guarantors": [
      { "loan_guarantor_id": 4, "guarantor_id": 9042, "guarantor_name": "FDSA", "guarantee_amount": 12000 }
    ]
  }
}
```

| Value | Meaning |
|-------|---------|
| `interest_due` | Unpaid scheduled interest due by the closure date |
| `interest_accrued` | Broken-period interest on the outstanding at the loan rate (actual / 365) from the last due date (or first disbursement) to the closure date |
| `interest_till_date` | `interest_due + interest_accrued` |
| `pending_charges` | Application charges not yet collected |
| `rebate` | Always 0 (no prepayment rebate configured) |
| `settlement_amount` | principal + interest till date + penalty + pending charges |
| `can_close` | `false` while a collection or disbursement is waiting for approval (message explains) |

---

## 4. LoanClosureAdd

```
POST /api/LoanClosureAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | Yes | Active, no pending collection / disbursement |
| `closure_date` | date | No | Default today; not before the last collection |
| `settlement_amount` | decimal | Yes | Must equal the preview `settlement_amount` (± 0.01) |
| `payment_mode_cd` | int | Unless settlement is 0 | `1` Cash, `2` Cheque, `3` Bank transfer |
| `trans_ref_no` | string | Mode 2 / 3 | Max 25 |
| `release_deposit_freeze` | bool | No | Default `true` |
| `release_mortgage` | bool | No | Default `true` |
| `remarks` | string | No | Max 250 |

In one transaction: the final collection is posted (narration *Loan closure*, no maker-checker), pending charges are collected, guarantors are released, deposit freezes / mortgages are released when asked, the receipt voucher is posted, and the loan account is set to **Closed** (`ln_status_cd = 2`) through the existing status procedure.

```json
{
  "loan_account_id": 9,
  "closure_date": "28/10/2026",
  "settlement_amount": 35086.16,
  "payment_mode_cd": 1,
  "release_deposit_freeze": true,
  "release_mortgage": true,
  "remarks": "Pre-closure"
}
```

### Success `200`

```json
{
  "success": true,
  "message": "Loan settled",
  "data": {
    "loan_account": { "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "principal_outstanding": 0, "ln_status_cd": 2, "ln_status": "Closed", "bucket": "closed", "...": "LoanBookList item" },
    "closure": {
      "loan_account_id": 9, "collection_id": 47, "trans_no": "LC-0000007", "settlement_amount": 35086.16,
      "voucher_id": 36, "voucher_no": "RV-2026-00004", "voucher_note": null,
      "released_freezes": 1, "released_mortgages": 1, "released_guarantors": 1
    }
  }
}
```

---

## 5. LoanClosureList

| Query | Type | Description |
|-------|------|-------------|
| `status` | string | `open` (active, nothing due — ready to close), `pending_dues` (active with dues), `closed` |
| `loan_account_id`, `branch_id` | int | |
| `from_date` / `to_date` | date | Closure date range |
| `keyword` / `search`, `page` / `per_page` | | |

```json
{
  "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "member_name": "Example Person", "scheme_name": "test 1",
  "loan_amount": 38000, "disbursed_amount": 38000, "principal_outstanding": 0,
  "pending_dues": 0, "closure_date": "28/10/2026", "settlement_amount": 35086.16,
  "final_due_date": "28/10/2027",
  "status": "closed", "status_desc": "Closed",
  "ln_status_cd": 2, "ln_status": "Closed",
  "branch_id": 2, "branch_name": "Salt Lake Branch"
}
```

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Loan account not found |
| `422` | Validation; loan not active / not disbursed; a collection or disbursement pending; effective / closure date in the future, before the first disbursement or before the last collection; amount above the limit; correction type 3; reason missing; settlement amount different from the computed one (*Settlement amount must be …*); payment mode / reference missing |
