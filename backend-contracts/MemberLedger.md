# MemberLedger API

Member-wise deposit ledger in two sections: **Savings (Deposit) transactions** and **Term Deposit transactions**. The first call lists the member's accounts per section; the transaction calls return the paginated ledger of one account (account id wise), with opening / closing balance and a running balance.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/MemberLedger` | `GET` | `USP_MEMBER_LEDGER_ACCOUNTS` |
| `/api/MemberLedgerSavingsTransactions` | `GET` | `USP_MEMBER_LEDGER_SUMMARY`, `USP_MEMBER_LEDGER_TRANSACTIONS` |
| `/api/MemberLedgerTermTransactions` | `GET` | `USP_MEMBER_LEDGER_SUMMARY`, `USP_MEMBER_LEDGER_TRANSACTIONS` |

| Item | Value |
|------|-------|
| Auth | `Authorization: Bearer {token}` |
| Database | `priomicro_basundhara` (tenant) |
| Tables | `mst_member`, `mst_deposit_account`, `mst_deposit_account_sb`, `mst_deposit_account_td`, `mst_deposit_scheme`, `trans_savings_transaction`, `trans_vouchers` |
| Procedure file | `database/procedures/priomicro_basundhara_member_ledger.sql` |
| Read only | Yes; nothing is changed and nothing is audited |

### Rules

- **Member's accounts:** individual deposit accounts (`cust_type_cd = 2`) where the member is the **primary** holder (`Cust_Id_Primay`) or a **joint** holder (`Cust_Id_Joint1` / `Cust_Id_Joint2`); `holder_role` says which. Group accounts are not part of a member's ledger.
- **Sections:** `deposit_type_cd` `1` Savings → `savings`, `2` Term Deposit → `term_deposit`.
- **Credit / debit:** Deposit (`trans_type_cd = 1`) = credit, Withdrawal (`2`) = debit.
- **Balance:** only **approved/posted** transactions (`status_cd = 2`, option group `48`) count. `running_balance` is the balance after each approved row in passbook order (`trans_date`, then `trans_id`); it is the same whatever the page, sort or date filter. Entered / rejected rows have `running_balance = null`.
- **Period summary:** `opening_balance` = posted balance before `from_date` (0 without `from_date`); `closing_balance` = opening + period credits − period debits.
- Transactions are entered through [SavingsTransaction.md](SavingsTransaction.md); accounts are maintained by [SavingsDepositAccount.md](SavingsDepositAccount.md) / [TermDepositAccount.md](TermDepositAccount.md).

---

## 1. MemberLedger

```
GET /api/MemberLedger?member_id=9043
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `member_id` | int | Yes | `mst_member.Member_Id` |
| `include_closed` | bool | No | Default `1` (closed accounts listed after open ones). `0` = open accounts only |

### Success `200`

```json
{
  "success": true,
  "message": "Member ledger retrieved successfully",
  "data": {
    "member": {
      "member_id": 9043, "member_code": "CUST-2026-0006", "ref_code": "CDASDFAS",
      "member_name": "DA", "mobile_no": "8567345242", "branch_id": 1
    },
    "savings": {
      "account_count": 1,
      "open_account_count": 1,
      "total_balance": 500,
      "total_credit": 500,
      "total_debit": 0,
      "accounts": [
        {
          "account_id": 17,
          "holder_role": "PRIMARY",
          "full_account_no": "HO0001/DS-0004/00001",
          "appl_no": "DA-2026-00003",
          "holder_name": "DA",
          "deposit_type_cd": 1,
          "deposit_type_desc": "Savings",
          "scheme_id": 2, "scheme_code": "DS-0004", "scheme_name": "test 2",
          "prod_type_cd": 2, "prod_type_desc": "Group",
          "branch_id": 1, "branch_code": "HO0001", "branch_name": "Head Office",
          "status_cd": 1, "status_desc": "Active",
          "is_closed": false, "closing_date": null,
          "start_date": "12/10/2026",
          "roi": 12,
          "current_balance": 500,
          "available_balance": 500,
          "inst_amount": null, "inst_no": null, "maturity_date": null, "maturity_amt": null,
          "total_credit": 500,
          "total_debit": 0,
          "posted_count": 1,
          "pending_count": 0,
          "last_trans_date": "14/10/2026"
        }
      ]
    },
    "term_deposit": {
      "account_count": 0, "open_account_count": 0, "total_balance": 0, "total_credit": 0, "total_debit": 0,
      "accounts": []
    }
  }
}
```

- Section totals: `total_balance` = sum of `current_balance` of **open** accounts; `total_credit` / `total_debit` = posted totals of all listed accounts.
- Term deposit accounts also fill `inst_amount`, `inst_no`, `maturity_date`, `maturity_amt`; `available_balance` = `current_balance`.
- A member without accounts returns both sections empty.
- `404` *Member not found*; `422` when `member_id` is missing.

---

## 2. MemberLedgerSavingsTransactions / MemberLedgerTermTransactions

Paginated ledger of **one** account of the member. Use the Savings endpoint for accounts from the `savings` section and the Term endpoint for accounts from the `term_deposit` section; both take the same parameters and return the same shape.

```
GET /api/MemberLedgerSavingsTransactions?member_id=9043&account_id=17&page=1&per_page=20
GET /api/MemberLedgerTermTransactions?member_id=9043&account_id=25&from_date=01/04/2026&to_date=31/03/2027&sort=asc
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `member_id` | int | Yes | Member |
| `account_id` | int | Yes | Account of that member (from `MemberLedger`) |
| `from_date` / `to_date` | date | No | `d/m/Y`, on `trans_date`; `to_date` ≥ `from_date` |
| `include_pending` | bool | No | Default `0` (posted only). `1` also lists pending / rejected rows |
| `sort` | string | No | `desc` newest first (default), `asc` passbook order (oldest first) |
| `page` / `per_page` | int | No | Default `1` / `50`, max `200` |

### Success `200`

```json
{
  "success": true,
  "message": "Savings ledger retrieved successfully",
  "data": {
    "member": { "member_id": 9043, "member_name": "DA", "...": "same as MemberLedger" },
    "account": { "account_id": 17, "full_account_no": "HO0001/DS-0004/00001", "...": "same as a MemberLedger account" },
    "summary": {
      "from_date": "20/10/2026",
      "to_date": null,
      "opening_balance": 500,
      "opening_date": "20/10/2026",
      "account_opening_deposit": 500,
      "opening_entry_matched": true,
      "total_credit": 300,
      "total_debit": 100,
      "closing_balance": 700,
      "posted_count": 2,
      "pending_count": 1,
      "rejected_count": 0
    },
    "page_summary": {
      "first_date": "20/10/2026",
      "last_date": "20/10/2026",
      "opening_balance": 500,
      "closing_balance": 800
    },
    "transactions": [
      {
        "trans_id": 33,
        "account_id": 17,
        "trans_no": "ST-0000006",
        "trans_date": "20/10/2026",
        "effect_date": "20/10/2026",
        "trans_mode": "CA",
        "trans_mode_desc": "Cash",
        "trans_type_cd": 1,
        "trans_type_desc": "Deposit",
        "trans_amount": 300,
        "credit_amount": 300,
        "debit_amount": 0,
        "running_balance": 800,
        "ledger_narration": "Deposit - Cash",
        "remarks": null,
        "branch_id": 1,
        "fo_id": null,
        "fo_name": null,
        "voucher_id": 101,
        "voucher_no": "RCP-00009",
        "status_cd": 2,
        "status_desc": "Approved",
        "created_by": 1,
        "created_by_name": "admin",
        "created_at": "20/10/2026 11:05:00",
        "approved_by": 1,
        "approved_by_name": "admin",
        "approved_at": "20/10/2026 11:05:00"
      }
    ]
  },
  "meta": { "total": 3, "page": 1, "per_page": 50, "last_page": 1, "has_more": false }
}
```

- `meta` paginates `transactions`; `member`, `account` and `summary` are the same on every page.
- `summary` covers the whole date range (not just the page). Pending / rejected counts are informational; they never change the balances.
- `page_summary.opening_balance` is the posted balance immediately before the chronologically earliest row on the current page; `closing_balance` is the posted balance after its chronologically latest row. `first_date` and `last_date` are those rows' transaction dates. These meanings do not reverse for descending display; for descending pages, an older page's closing balance equals the adjacent newer page's opening balance when no rows are omitted. Empty or out-of-range pages return null page-summary fields. Pending or rejected rows do not change balances.
- To display a financial-year opening line, get the selected year's start and end dates from `GET /api/FinYearGet`, then send them as `from_date` and `to_date` on every page, for example `from_date=01/04/2026&to_date=31/03/2027`. Show `summary.opening_balance` as **By Balance** on the start date; it includes posted activity strictly before that date.
- For an all-history savings ledger (`from_date` omitted), the API reads `account_opening_deposit` from the latest `mst_deposit_account_sb.Opening_Deposit`. When the first posted transaction is an identifiable opening entry for that exact amount, `opening_entry_matched` is true, `opening_balance` uses that amount, and `opening_date` is the entry date. That entry is excluded from the period credits, count and transaction list, so it is not counted twice. If the opening entry is missing or does not match, `opening_entry_matched` is false: the account value is still returned as `account_opening_deposit`, but the posted ledger opening remains zero and its transactions remain unchanged. Reconcile the mismatch; never add the unmatched amount to the ledger automatically. Term-deposit accounts may return null for the account opening deposit.
- With an explicit `from_date`, the opening balance is the sum of posted transactions strictly before that date; a posted opening transaction within the selected period remains in the transaction list. When an end date precedes the recorded opening entry, that entry does not affect the report. `page_summary` balances always follow the posted ledger, including a matched opening entry.
- The procedure appends a third result set containing the page summary. Its seven arguments and first two result sets are unchanged; direct procedure callers should drain the third set. The portal BFF must forward the date filters and pass `data.page_summary` to its UI.

### Errors

| Message | Status |
|---------|--------|
| `Member not found` | 404 |
| `Deposit account not found for this member` (account does not exist or the member is not its primary / joint holder) | 404 |
| `This is not a savings account` / `This is not a term deposit account` (wrong endpoint for the account's section) | 422 |
| Validation (`member_id` / `account_id` missing, bad date, `to_date` before `from_date`, `sort` not `asc` / `desc`) | 422 |

---

## 3. Group account overview

`GET /api/MemberLedgerGroupAccounts` returns group-owned deposit accounts and the individual accounts of the group's current members in one paginated query. It is a distinct overview; the existing individual member-ledger and deposit-account endpoints retain their contracts. It requires an authenticated bearer token and **Read** permission for `/deposits/member-ledger`.

| Query | Required | Description |
| --- | --- | --- |
| `group_id` | Yes | Positive group ID. |
| `branch_id` | No | Positive account-branch filter. A branch user is restricted to their authenticated branch and cannot select another. |
| `deposit_type_cd` | No | `1` savings, `2` term; omit for both. |
| `account_state` | No | `open` (default), `closed`, or `all`, based on whether `closing_date` is null. |
| `status_cd` | No | Exact operational-status code, integer 0–127; independent of `account_state`. |
| `scheme_id` | No | Positive scheme ID. |
| `keyword` | No | Up to 150 characters; searches account number, holder name, current group-member name or reference, or the group name/code for group-owned accounts. |
| `page`, `per_page` | No | Positive integers; default 1 and 50; `per_page` maximum 200. |

A current member has an active membership row, `Join_Date` on or before the database server's current date, no exit date on or before that date, and an active member record. Former, future and inactive members are excluded. Inactive groups may still have group-owned accounts listed. For branch-restricted users, both current members and returned accounts must be in the authenticated branch; the selected group must also belong to that branch. Head-office users may see qualifying accounts in other branches unless they supply `branch_id`. A joint account is returned once even when multiple current members hold it. `holders.primary`, `holders.joint1`, and `holders.joint2` identify current group members in those positions; other holders are not disclosed by these fields. A group-owned account has `owner_type: "group"` and `holders: null`; the group ID is never presented as a member ID.

Accounts are ordered by ascending `account_id`, a unique tie-breaker. Filters and deduplication are applied before pagination. `meta.total` counts accounts matching all filters including `deposit_type_cd`. The two `sections` counts and balance totals apply all filters **except** `deposit_type_cd`, allowing the UI to show both tabs. Totals include closed accounts only if `account_state` includes them. Amounts are decimal strings; nullable account balances and term fields remain null. A section total sums known balances; if `balance_unknown_count` is nonzero, that total is incomplete and the UI must not treat missing balances as zero.

The endpoint reads membership, account rows and section totals in a single tenant transaction. Basundhara uses repeatable-read isolation. Temporary-table population may briefly hold database read locks and delay concurrent account writes. Each page is a new request and snapshot: account or membership changes between pages can change totals or shift rows. Restart pagination when the operator changes filters or needs a fresh overview.

Example request:

```text
GET /api/MemberLedgerGroupAccounts?group_id=1&deposit_type_cd=1&account_state=open&page=1&per_page=20
```

Example savings page (IDs and values are illustrative):

```json
{
  "success": true,
  "message": "Group accounts retrieved successfully",
  "data": {
    "group": {"group_id": 1, "group_code": "G1", "group_name": "Group One", "branch_id": 2, "status_cd": 1},
    "sections": {
      "savings": {"account_count": 21, "total_balance": "2500.00", "balance_unknown_count": 0},
      "term_deposit": {"account_count": 2, "total_balance": "6000.00", "balance_unknown_count": 0}
    },
    "accounts": [
      {"account_id": 11, "account_no": "SB-11", "deposit_type_cd": 1, "cust_type_cd": 1, "owner_type": "group", "holder_name": "Group One", "branch_id": 2, "branch_code": "B2", "branch_name": "Branch", "scheme_id": 4, "scheme_code": "SB", "scheme_name": "Savings", "prod_type_cd": 1, "prod_type_desc": "Savings", "status_cd": 1, "status_desc": "Active", "is_closed": false, "closing_date": null, "start_date": "01/04/2026", "current_balance": "1000.00", "available_balance": "1000.00", "inst_amount": null, "inst_no": null, "maturity_date": null, "maturity_amt": null, "holders": null},
      {"account_id": 12, "account_no": "SB-12", "deposit_type_cd": 1, "cust_type_cd": 2, "owner_type": "individual", "holder_name": "Member A", "branch_id": 2, "branch_code": "B2", "branch_name": "Branch", "scheme_id": 4, "scheme_code": "SB", "scheme_name": "Savings", "prod_type_cd": 1, "prod_type_desc": "Savings", "status_cd": 1, "status_desc": "Active", "is_closed": false, "closing_date": null, "start_date": "01/04/2026", "current_balance": "1500.00", "available_balance": "1500.00", "inst_amount": null, "inst_no": null, "maturity_date": null, "maturity_amt": null, "holders": {"primary": {"member_id": 5, "member_name": "Member A", "ref_code": "M5"}, "joint1": {"member_id": 6, "member_name": "Member B", "ref_code": "M6"}, "joint2": null}}
    ]
  },
  "meta": {"total": 21, "page": 1, "per_page": 20, "last_page": 2, "has_more": true}
}
```

The example omits other account rows for brevity. Request page 2 with the same filters and `page=2`; `meta.has_more` becomes false for this example. For term deposits, use `deposit_type_cd=2`; each returned account has `deposit_type_cd: 2` and may include `inst_amount: "500.00"`, `inst_no: 12`, `maturity_date: "01/04/2028"`, and `maturity_amt: "6200.00"`. A group with no qualifying accounts returns `accounts: []`, both section counts `0`, and `meta.total: 0`, `meta.last_page: 1`, `meta.has_more: false`.

Unauthenticated requests return 401. Missing menu permission or unauthorized branch returns 403; a group not found returns 404 for an authorized head-office caller (branch middleware may return 403 without disclosing existence). Invalid filters return 422. Business error envelopes use `success: false`, `message`, `errors`, and `data: null`; request-validation responses can include field errors. Unexpected failures return a generic 500 without SQL details.

For an individual account, use `MemberLedgerSavingsTransactions` or `MemberLedgerTermTransactions` with an eligible holder's `member_id`. For group-owned accounts, use `GET /api/SavingsTransactionList?group_id={group_id}&account_id={account_id}&deposit_type_cd={1_or_2}` with its separate transaction-list read grant and creator/branch restrictions; this is not the same authorization or passbook contract as the member-ledger transaction endpoints. See [SavingsTransaction.md](SavingsTransaction.md). The overview itself never writes balances or transactions.

## Frontend UI/UX guide

**Member ledger page** (open from the member profile or a member search)
1. Header: member name, code / ref code, mobile (from `data.member`).
2. Two tabs: **Deposit (Savings)** and **Term Deposit**, each with a count badge (`account_count`). Show the tab summary: total balance (open accounts), total credit, total debit.
3. In each tab, an account selector (cards or dropdown) from `accounts[]`: `full_account_no`, scheme, product, `holder_role` chip (Primary / Joint), status, `current_balance`. Closed accounts greyed out with a "Closed" badge. For term deposits also show installment, maturity date and amount.
4. Selecting an account loads `MemberLedgerSavingsTransactions` (Savings tab) or `MemberLedgerTermTransactions` (Term tab) with `account_id`.

**Ledger table**
- Filter bar: date range (`from_date` / `to_date`), "Show pending" toggle (`include_pending=1`), sort toggle (Newest first / Passbook order).
- Summary strip above the table: Opening balance, Total credit, Total debit, Closing balance (from `summary`).
- Columns: Date, Trans No, Particulars (`ledger_narration` or `trans_type_desc` + `trans_mode_desc`), Voucher No, Credit, Debit, Balance (`running_balance`), Status.
- Entered (pending) rows (`status_cd = 1`): amber "Entered" badge and an empty Balance cell; rejected rows (`status_cd = 3`) struck through.
- Pagination from `meta` (`page`, `last_page`, `has_more`); keep filters when changing page. Reset to page 1 when filters or the account change.
- Empty state: "No transactions for this period".

Branch users only receive accounts belonging to their authenticated branch, including when a member has accounts in multiple branches. `USP_MEMBER_LEDGER_ACCOUNTS` now appends argument 4, `p_branch_id INT`; the service binds trusted request scope. NULL preserves the organization-wide administrator/head-office view. Existing result columns are preserved. Direct callers must supply the new argument.
