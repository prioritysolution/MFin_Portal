> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

# Loan Book, Schedule & Member Ledger

Screens: **Loan Book** (`/lms/loan-book`), loan account drawer, repayment schedule tab, member ledger.

Tables: `mst_loan_account`, `trans_loanac_schedule`, `trans_loan_collection`, `mst_loan_account_disbursement`.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanBookList` | `GET` | `USP_LOAN_BOOK_LIST` |
| `/api/LoanAccountGet` | `GET` | `USP_LOAN_BOOK_LIST` (one row) + schedule, collections, disbursements, adjustments, charges, guarantors, mortgages, freezes |
| `/api/LoanScheduleList` | `GET` | `USP_LOAN_SCHEDULE_LIST` |
| `/api/LoanMemberLedger` | `GET` | `USP_LOAN_MEMBER_LEDGER` |

> The design calls the book list `LoanAccountList`; that name is already taken by the existing loan-account master API (`/api/LoanAccountList`), which also supports member/group/batch resolution (`batch_id`, `batch_request_id`, `group_id`, `group_name`, `interest_amount`, `amount_receivable`), while the full book is `/api/LoanBookList`.

### Computed values (all "as on" `as_on_date`, default today)

| Value | Meaning |
|-------|---------|
| `principal_outstanding` | Disbursed − principal collected − principal waived (+ capitalized interest) |
| `overdue_principal` / `overdue_interest` | Unpaid scheduled amounts with due date before the as-on date |
| `principal_due` / `interest_due` | Overdue + the installment due on the as-on date |
| `penalty_due` | Scheme penalty on overdue installments − penalty already collected / waived |
| `dpd` | Days past due of the oldest unpaid installment (0 when nothing overdue) |
| `bucket` | `current` (DPD 0), `par` (DPD ≥ 1, below the scheme's NPA days), `npa` (DPD ≥ scheme NPA days, or marked NPA), `closed` (closed / written off) |
| `is_defaulter` / `is_npa` | Manual flags (see [08](08_LoanMonitoring.md)) |

---

## 1. LoanBookList

The existing tenant procedure `USP_LOAN_BOOK_LIST` also supports the field-agent scheduled-installment list using the internal `agent_all`, `agent_due`, and `agent_collected` bucket values. Its 15 arguments and three result sets remain in order; extra agent-specific fields and summary counts are appended. The portal endpoint retains its existing public bucket values. See [the field-agent collection guide](../appapidoc/LoanAndDepositCollections.md).

```
GET /api/LoanBookList?bucket=par&page=1&per_page=20
```

| Query | Type | Description |
|-------|------|-------------|
| `loan_account_id`, `branch_id`, `group_id`, `center_id`, `scheme_id`, `fo_id`, `member_id` | int | |
| `ln_status_cd` | int | Group 40: 1 Active, 2 Closed, 3 Approval Pending |
| `bucket` | string | `current`, `par`, `npa`, `closed`, `approval_pending`, or a DPD range `par_1_30`, `par_31_60`, `par_61_90`, `npa_90_plus` |
| `is_defaulter`, `is_npa` | bool | |
| `as_on_date` | date | Default today |
| `keyword` / `search` | string | Loan account no, application no, member / group name, mobile |
| `page` / `per_page` | int | |

### Success `200`

```json
{
  "success": true,
  "message": "Loan book retrieved successfully",
  "data": [
    {
      "loan_account_id": 9, "loan_account_no": "LN-2026-00005",
      "application_id": 13, "application_no": "LA-2026-00001",
      "cust_type_cd": 2, "cust_type": "Individual",
      "member_id": 9046, "member_name": "Example Person", "member_ref_code": "CUST-2026-0009", "mobile_no": "REDACTED",
      "group_id": null, "group_name": null, "center_id": null, "center_name": null,
      "scheme_id": 9, "scheme_name": "test 1",
      "loan_date": "28/10/2026", "loan_amount": 38000, "interest_rate": 18, "disbursed_amount": 38000,
      "principal_outstanding": 35086.16,
      "total_collected": 3483.84, "principal_collected": 2913.84, "interest_collected": 570,
      "installment_amount": 3483.84, "tenure": 12, "paid_installments": 1,
      "next_due_date": "28/12/2026", "next_due_amount": 3483.84,
      "principal_due": 0, "interest_due": 0,
      "overdue_principal": 0, "overdue_interest": 0, "overdue_amount": 0, "overdue_installments": 0,
      "penalty_due": 0, "oldest_due_date": null, "dpd": 0, "bucket": "current",
      "is_defaulter": false, "is_npa": false,
      "final_due_date": "28/10/2027", "ln_status_cd": 1, "ln_status": "Active",
      "branch_id": 2, "branch_name": "Salt Lake Branch", "fo_id": 2, "fo_name": "Example Person"
    }
  ],
  "meta": {
    "total": 1, "page": 1, "per_page": 20, "last_page": 1, "has_more": false,
    "summary": {
      "total_count": 1, "active_count": 1,
      "total_outstanding": 35086.16, "total_overdue": 0,
      "par_count": 0, "par_amount": 0, "npa_count": 0, "npa_amount": 0,
      "current_count": 1, "closed_count": 0
    }
  }
}
```

`meta.summary` covers **all** rows matching the filters (not only the page) — use it for the KPI cards.

---

## 2. LoanAccountGet

```
GET /api/LoanAccountGet?loan_account_id=9&as_on_date=28/10/2026
```

`data` = the book row above plus:

| Key | Content |
|-----|---------|
| `schedule` | `LoanScheduleList` rows |
| `collections` | `LoanCollectionList` items of this loan (see [06](06_LoanCollection.md)) |
| `disbursements` | `LoanDisbursementList` items (see [04](04_LoanDisbursement.md)) |
| `adjustments` | `LoanAdjustmentList` items (see [07](07_LoanAdjustmentClosure.md)) |
| `charges`, `guarantors`, `mortgages`, `deposit_freezes` | Child lists of the application (see [02](02_LoanApplicationChildren.md)) |

`404` *Loan account not found*.

---

## 3. LoanScheduleList

```
GET /api/LoanScheduleList?loan_account_id=9
```

| Query | Type | Required |
|-------|------|----------|
| `loan_account_id` | int | Yes |
| `as_on_date` | date | No (decides Due / Overdue) |

Paid amounts are allocated FIFO from approved collections.

```json
{
  "success": true,
  "message": "Repayment schedule retrieved successfully",
  "data": [
    {
      "schedule_id": 101, "loan_account_id": 9, "installment_no": 1, "due_date": "28/11/2026",
      "principal_due": 2913.84, "interest_due": 570, "total_due": 3483.84,
      "principal_waived": 0, "interest_waived": 0, "advance_paid": 3483.84,
      "principal_paid": 2913.84, "interest_paid": 570, "paid_amount": 3483.84, "balance_due": 0,
      "outs_principal": 35086.16, "collection_id": 41, "collection_trans_no": "LC-0000003",
      "status": "Paid"
    }
  ]
}
```

`status`: `Paid`, `Partly Paid`, `Due` (first unpaid on / after the as-on date), `Overdue` (before the as-on date), `Upcoming`, `Closed` (unpaid rows of a closed / written-off loan).

---

## 4. LoanMemberLedger

Principal statement of a loan account, or of every loan of a member (as borrower, joint applicant or group member).

```
GET /api/LoanMemberLedger?member_id=9046&from_date=01/10/2026&to_date=31/10/2026
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | One of the two | |
| `member_id` | int | One of the two | |
| `from_date` / `to_date` | date | No | Entries before `from_date` form the opening balance |

- **Debit**: approved disbursement (gross) and capitalized interest. **Credit**: principal collected and principal waived.
- `interest`, `penalty`, `total` are informational (amounts collected / waived on that entry).
- `balance` = running principal balance (`opening_balance` + debit − credit).

```json
{
  "success": true,
  "message": "Member ledger retrieved successfully",
  "data": {
    "opening_balance": 0,
    "entries": [
      { "date": "28/10/2026", "entry_date": "28/10/2026", "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "entry_type": "disbursement", "ref_no": "DB-000001", "voucher_id": null, "voucher_no": null, "narration": "Loan disbursement", "debit": 20000, "credit": 0, "interest": 0, "penalty": 0, "total": 20000, "balance": 20000 },
      { "date": "28/10/2026", "entry_date": "28/10/2026", "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "entry_type": "collection", "ref_no": "LC-0000003", "voucher_id": 33, "voucher_no": "RV-2026-00002", "narration": "Advance collection", "debit": 0, "credit": 2913.84, "interest": 570, "penalty": 0, "total": 3483.84, "balance": 17086.16 }
    ],
    "closing_balance": 17086.16
  }
}
```

`entry_type`: `disbursement`, `collection`, `adjustment`.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Loan account not found (Get / Schedule) |
| `422` | Missing `loan_account_id` (Get / Schedule) or both `loan_account_id` and `member_id` (Ledger); `to_date` before `from_date` |

`LoanMemberLedger` filters loan accounts by the authenticated branch before computing opening balances and entries. `USP_LOAN_MEMBER_LEDGER` appends argument 5, `p_branch_id INT`; NULL retains administrator/head-office scope. Direct callers must supply it. The existing result-set order is unchanged.
