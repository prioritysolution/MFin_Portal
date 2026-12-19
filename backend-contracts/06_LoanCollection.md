> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

# Loan Collection (EMI / overdue / advance)

**Ordering:** The collection list orders by collection, loan account, voucher, branch and field-officer codes. Codes use natural ascending order before pagination; a record ID breaks ties.

Screens: **Collection** (`/lms/collection`) — individual collection modal, group meeting (bulk) collection, collection list, advance & overdue tabs, checker approval, reversal.

Tables: `trans_loan_collection` (one row per receipt), `trans_loan_collection_bulk` (member split of a group receipt), `trans_loanac_schedule`, `mst_loan_account`, `trans_vouchers`.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanCollectionList` | `GET` | `USP_LOAN_COLLECTION_LIST` |
| `/api/LoanCollectionMemberList` | `GET` | `USP_LOAN_COLLECTION_MEMBERS` |
| `/api/LoanCollectionDue` | `GET` | `USP_LOAN_COLLECTION_DUE` |
| `/api/LoanCollectionSheet` | `GET` | `USP_LOAN_COLLECTION_SHEET` |
| `/api/LoanCollectionAdd` | `POST` | `USP_LOAN_COLLECTION_ADD` |
| `/api/LoanCollectionBulkAdd` | `POST` | `USP_LOAN_COLLECTION_ADD` + `_BULK_MEMBER_SAVE` + `_BULK_FINALIZE` (per loan account) |
| `/api/LoanCollectionApprove` | `POST` | `USP_LOAN_COLLECTION_APPROVE` |
| `/api/LoanCollectionReverse` | `POST` | `USP_LOAN_COLLECTION_REVERSE` |
| `/api/LoanAdvanceList` | `GET` | `USP_LOAN_ADVANCE_LIST` |
| `/api/LoanOverdueList` | `GET` | `USP_LOAN_OVERDUE_LIST` |

Audit menu: `LoanCollection`.

### Money rules

- **Split** of every receipt: **penalty → interest due → principal due**. With `is_advance = true` the rest prepays future installments (interest then principal, installment by installment). Without it, an amount above what is payable is rejected (*Amount exceeds the total payable on this loan by …*).
- "Due" = unpaid scheduled amounts with due date on / before the **effect date** + penalty on overdue installments.
- **Maker-checker** (`mst_settings_maker_checker`, Voucher_Type 1 = receipt): above the threshold the receipt is saved with `tr_status_cd = 1` (Entered / pending) and only affects the loan after approval. One pending collection per loan at a time.
- Approved receipts reduce the outstanding, mark schedule rows paid and post a **receipt voucher** (when ledgers are mapped; otherwise `voucher_note`). A `LOAN_REPAYMENT` row in `trans_financial_transaction_link` identifies the collection through `Loan_Collection_Id`, including while it is pending; the receipt voucher is referenced by `trans_loan_collection.Voucher_Id` after posting. Cash, cheque and bank payments have no linked savings transaction; `Savings_Trans_Id` is reserved for a supported savings-funded repayment workflow, which is not currently available.
- `tr_status_cd` (group 48): 1 Entered (pending), 2 Approved, 3 Rejected, 4 Reversed.
- `collection_type` is derived: `regular`, `overdue`, `advance`, `closure`, `adjustment` (waivers — see [07](07_LoanAdjustmentClosure.md)).

---

## 1. LoanCollectionList

```
GET /api/LoanCollectionList?collection_type=regular&from_date=01/10/2026&to_date=31/10/2026
```

| Query | Type | Description |
|-------|------|-------------|
| `collection_id`, `loan_account_id`, `member_id`, `group_id`, `fo_id`, `branch_id` | int | |
| `payment_mode_cd` | int | Group 41 |
| `tr_status_cd` | int | `1` = pending approval queue |
| `collection_type` | string | `regular`, `overdue`, `advance`, `closure`, `adjustment`. Default: all except adjustments |
| `from_date` / `to_date` | date | Collection date range |
| `keyword` / `search` | string | Receipt no, loan account no, member / group name |
| `page` / `per_page` | int | |

### List item

```json
{
  "collection_id": 41, "trans_no": "LC-0000003",
  "loan_account_id": 9, "loan_account_no": "LN-2026-00005",
  "cust_type_cd": 2, "member_id": 9046, "member_name": "Example Person", "group_id": null, "group_name": null,
  "collection_date": "28/10/2026 13:19:22", "effect_date": "28/10/2026",
  "payment_mode_cd": 1, "payment_mode": "Cash",
  "principal_collected": 2913.84, "interest_collected": 570, "penalty_collected": 0, "total_collected": 3483.84,
  "interest_demand": 0, "interest_due": 0, "interest_capitalized": 0,
  "outs_principal": 35086.16, "trans_ref_no": null,
  "ledger_narration": "Advance collection", "collection_type": "advance", "member_count": 0,
  "fo_id": 2, "fo_name": "Example Person", "branch_id": 2, "branch_name": "Salt Lake Branch",
  "voucher_id": 33, "voucher_no": "RV-2026-00002",
  "tr_status_cd": 2, "tr_status": "Approved", "remarks": null,
  "created_by": 1, "created_by_name": "Example Person", "created_at": "28/10/2026 13:19:22"
}
```

`member_count` > 0 → group receipt; load the split with `LoanCollectionMemberList`.

---

## 2. LoanCollectionMemberList

```
GET /api/LoanCollectionMemberList?collection_id=42
```

```json
{
  "success": true,
  "message": "Collection members retrieved successfully",
  "data": [
    { "detail_id": 7, "collection_id": 42, "customer_id": 9041, "member_name": "Example Person", "member_ref_code": "CUST-2026-0001", "group_id": 1, "group_name": "Shakti SHG", "principal_amount": 1000, "interest_amount": 0, "penalty_amount": 0, "total_amount": 1000, "interest_demand": 0, "interest_due": 0, "principal_outstanding": 16543.08 }
  ]
}
```

---

## 3. LoanCollectionDue — prefill the collection modal

```
GET /api/LoanCollectionDue?loan_account_id=9&collection_date=28/10/2026
```

```json
{
  "success": true,
  "message": "Collection due retrieved successfully",
  "data": {
    "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "cust_type_cd": 2, "member_name": "Example Person",
    "as_on_date": "28/10/2026",
    "principal_due": 0, "interest_due": 0, "penalty_due": 0, "total_due": 0,
    "overdue_principal": 0, "overdue_interest": 0, "overdue_installments": 0, "dpd": 0,
    "next_due_date": "28/11/2026", "next_due_amount": 3483.84, "installment_amount": 3483.84,
    "principal_outstanding": 38000, "max_advance_principal": 38000,
    "ln_status_cd": 1, "ln_status": "Active",
    "has_pending_collection": false
  }
}
```

- Default amount for the modal: `total_due` (or `next_due_amount` when nothing is due and the borrower pays in advance).
- Maximum with `is_advance`: `total_due` + future interest + `max_advance_principal`.
- `has_pending_collection = true` → show "waiting for approval" and block a new entry.

---

## 4. LoanCollectionSheet — group / centre meeting demand sheet

```
GET /api/LoanCollectionSheet?group_id=1&collection_date=28/10/2026
```

At least one of `group_id`, `center_id`, `fo_id`, `branch_id` is required (`422` otherwise). Active, disbursed loans only.

```json
{
  "success": true,
  "message": "Collection sheet retrieved successfully",
  "data": {
    "loans": [
      { "loan_account_id": 10, "loan_account_no": "LN-2026-00006", "cust_type_cd": 1, "member_id": null, "member_name": "Example Person", "mobile_no": null, "group_id": 1, "group_name": "Shakti SHG", "scheme_name": "test 1", "installment_amount": 2902.3, "principal_due": 2400, "interest_due": 502.3, "penalty_due": 0, "total_due": 2902.3, "overdue_installments": 0, "dpd": 0, "next_due_date": "28/11/2026", "principal_outstanding": 33500, "has_pending_collection": false, "fo_name": "Example Person" }
    ],
    "members": [
      { "loan_account_id": 10, "customer_id": 9041, "member_name": "Example Person", "member_ref_code": "CUST-2026-0001", "group_id": 1, "share_percent": 50, "principal_due": 1200, "interest_due": 251.15, "penalty_due": 0, "total_due": 1451.15, "principal_outstanding": 16750 }
    ]
  }
}
```

`members` only exists for group loans: each member's share = member sanction amount / total (falls back to requested amount). Use it to build the per-member entry grid for `LoanCollectionBulkAdd`.

---

## 5. LoanCollectionAdd — individual receipt

```
POST /api/LoanCollectionAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | Yes | Active and disbursed; no pending collection |
| `total_collected` (alias `amount`) | decimal | Yes | > 0, ≤ payable (see rules) |
| `is_advance` | bool | No | Allow prepayment of future installments |
| `collection_date` | datetime | No | Default now; not in the future |
| `effect_date` | date | No | Default the collection date; ≤ today, ≥ first disbursement (back-dated value date) |
| `payment_mode_cd` | int | Yes | `1` Cash, `2` Bank cheque, `3` Bank transfer |
| `trans_ref_no` | string | Mode 2 / 3 | Cheque / UTR no, max 25 |
| `fo_id` | int | No | Active staff (collector) |
| `remarks` | string | No | Max 250 |

```json
{
  "loan_account_id": 9,
  "total_collected": 3483.84,
  "is_advance": true,
  "collection_date": "28/10/2026",
  "payment_mode_cd": 1,
  "fo_id": 2,
  "remarks": "First EMI paid early"
}
```

### Success `201`

`data` = list item + posting details:

```json
{
  "success": true,
  "message": "Collection posted",
  "data": {
    "collection_id": 41, "trans_no": "LC-0000003", "loan_account_id": 9, "...": "list item fields",
    "principal_collected": 2913.84, "interest_collected": 570, "penalty_collected": 0, "total_collected": 3483.84,
    "outs_principal": 35086.16, "voucher_id": 33, "voucher_no": "RV-2026-00002", "voucher_note": null,
    "tr_status_cd": 2, "tr_status": "Approved"
  }
}
```

Pending (maker-checker): message *Collection saved and sent for approval*, `tr_status_cd = 1`, no voucher yet.

---

## 6. LoanCollectionBulkAdd — group meeting collection

One receipt per loan account (sum of its members' amounts), with the member split saved and principal / interest / penalty shared pro rata.

```
POST /api/LoanCollectionBulkAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `group_id` | int | Yes | |
| `members` | array | Yes | Rows from `LoanCollectionSheet.members` |
| `members.*.customer_id` | int | Yes | Must be on that loan (group loan: member on the application) |
| `members.*.loan_account_id` | int | Yes | |
| `members.*.total_amount` | decimal | Yes | ≥ 0; rows with 0 are skipped (at least one > 0) |
| `is_advance`, `collection_date`, `effect_date`, `payment_mode_cd`, `trans_ref_no`, `fo_id`, `remarks` | | | Same as `LoanCollectionAdd` (apply to every receipt) |

```json
{
  "group_id": 1,
  "collection_date": "28/10/2026",
  "payment_mode_cd": 1,
  "fo_id": 2,
  "is_advance": true,
  "members": [
    { "customer_id": 9041, "loan_account_id": 10, "total_amount": 1500 },
    { "customer_id": 9045, "loan_account_id": 10, "total_amount": 1500 }
  ]
}
```

### Success `201`

```json
{
  "success": true,
  "message": "1 collection(s) saved",
  "data": {
    "group_id": 1,
    "total_collected": 3000,
    "collections": [
      {
        "collection_id": 42, "trans_no": "LC-0000004", "loan_account_id": 10, "total_collected": 3000, "member_count": 2,
        "...": "collection response as in LoanCollectionAdd",
        "members": [ { "customer_id": 9041, "total_amount": 1500, "principal_amount": 1199.6, "interest_amount": 300.4, "...": "LoanCollectionMemberList row" } ]
      }
    ]
  }
}
```

Everything is in one transaction: if any receipt fails, nothing is saved.

---

## 7. LoanCollectionApprove (checker)

```json
{ "collection_id": 43, "tr_status_cd": 2, "remarks": "Verified cash" }
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `collection_id` | int | Yes | Pending (`tr_status_cd = 1`) |
| `tr_status_cd` | int | Yes | `2` Approve, `3` Reject |
| `remarks` | string | Reject: Yes | Max 250 |

Checker rights as for disbursements (checker / admin role; the maker cannot approve their own entry under dual authorisation). Message *Collection approved* / *Collection rejected*; `data` = collection response with `voucher_id`, `voucher_no`, `voucher_note`.

---

## 8. LoanCollectionReverse

Reverses an approved cash / bank receipt of an active loan: status 4 Reversed, outstanding restored, schedule refreshed, mirror (reversal) voucher posted.

```json
{ "collection_id": 41, "reason": "Cheque bounced" }
```

Not allowed for adjustments (waivers), closure receipts or loans that are closed / written off. Response adds `reversal_voucher_id`, `reversal_voucher_no`; message *Collection reversed*.

---

## 9. LoanAdvanceList

Receipts entered with `is_advance`.

| Query | Type | Description |
|-------|------|-------------|
| `loan_account_id`, `fo_id`, `branch_id`, `tr_status_cd` | int | |
| `from_date` / `to_date` | date | |
| `as_on_date` | date | Decides how much advance has been adjusted |
| `keyword` / `search`, `page` / `per_page` | | |

```json
{
  "collection_id": 41, "trans_no": "LC-0000003", "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "member_name": "Example Person",
  "collection_date": "28/10/2026 13:19:22", "effect_date": "28/10/2026", "total_collected": 3483.84,
  "advance_amount": 3483.84, "adjusted_amount": 0, "balance_advance": 3483.84,
  "payment_mode_cd": 1, "payment_mode": "Cash", "trans_ref_no": null,
  "fo_id": 2, "fo_name": "Example Person", "branch_id": 2, "branch_name": "Salt Lake Branch",
  "tr_status_cd": 2, "tr_status": "Approved"
}
```

- `advance_amount` = part that paid installments due after the effect date.
- `adjusted_amount` = part of it whose installments have fallen due by `as_on_date`.
- `balance_advance` = the rest.

---

## 10. LoanOverdueList

Active loans with DPD > 0.

| Query | Type | Description |
|-------|------|-------------|
| `branch_id`, `fo_id`, `group_id`, `scheme_id` | int | |
| `min_dpd` / `max_dpd` | int | DPD range (e.g. 1–30) |
| `as_on_date` | date | |
| `keyword` / `search`, `page` / `per_page` | | |

```json
{
  "success": true,
  "message": "Overdue loans retrieved successfully",
  "data": [
    {
      "loan_account_id": 7, "loan_account_no": "LN-2026-00003", "member_id": 9043, "member_name": "Example Person", "mobile_no": "REDACTED",
      "group_name": null, "scheme_name": "test 1", "branch_id": 2, "branch_name": "Salt Lake Branch",
      "oldest_due_date": "28/08/2026", "dpd": 61, "overdue_installments": 2,
      "overdue_principal": 5800, "overdue_interest": 1100, "penalty_due": 120, "total_overdue": 7020,
      "collected_this_month": 0, "principal_outstanding": 30500,
      "bucket": "par", "is_defaulter": false, "is_npa": false, "fo_id": 2, "fo_name": "Example Person"
    }
  ],
  "meta": {
    "total": 1, "page": 1, "per_page": 20, "last_page": 1, "has_more": false,
    "summary": { "total_count": 1, "total_overdue_principal": 5800, "total_overdue_interest": 1100, "total_penalty_due": 120, "total_overdue": 7020, "total_outstanding": 30500 }
  }
}
```

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Loan account / collection not found |
| `422` | Validation (mode 2 / 3 without `trans_ref_no`); sheet without group / centre / FO / branch; loan not active or not disbursed; a collection is pending; date / effect date in the future or before the first disbursement; FO not active; amount above payable; member not on the loan / listed twice; member amounts not adding up; no member amount entered; approve a non-pending receipt; reject / reverse without reason; reverse a non-approved receipt, an adjustment or a closed loan; checker rights |

**Code ordering:** The advance collection list orders by collection and loan account codes before applying pagination; date and record ID break ties.
