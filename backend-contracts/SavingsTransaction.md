# SavingsTransaction API

**Basundhara release decision (14 December 2026): HOLD pending hosted verification.** The previously failing voucher rollback paths are fixed in this Laravel checkout and passed authenticated verification with synthetic users on disposable MariaDB. Confirm the hosted Laravel deployment and the authenticated portal/BFF flow before enabling savings writes.

## Portal release handoff

The older portal reads a per-organization `MFIN_VERIFIED_API_CAPABILITIES` entry. With the backend-driven portal patch, the server calls [`GET /api/auth/financial-capabilities`](Auth.md#financial-capabilities) using the session token. It enables the feature when Laravel returns `savings_transaction_writes: true` for the same organization. A successful history or balance read does not enable writes. The BFF uses the same check and returns HTTP `503` when the tenant release is incompatible or unavailable.

| Release identifier | Verified value |
| --- | --- |
| Organization ID from authenticated session | `1` (number, not organization code `101`) |
| Tenant database | `priomicro_basundhara` |
| Laravel base URL | `http://116.193.129.229/priosuitelte` |
| Capability | `savings_transaction_writes` |

Deploy the updated Laravel and portal builds together. Remove any savings entries from the portal environment once the updated portal is deployed. Leave unrelated capability entries in place. Keep `NEXT_PUBLIC_API_BASE_URL` pointed at Laravel's base URL, without an additional `/api`.

| Portal BFF POST path | Laravel API target |
| --- | --- |
| `/api/deposits/savings-transactions` | `/api/SavingsTransactionAdd` for `action: "add"`, `/api/SavingsTransactionApprove` for `action: "approve"` |
| `/api/deposits/savings-transactions/group-collection` | `/api/SavingsGroupCollectionDeposit` or `/api/SavingsGroupCollectionWithdrawal` |
| `/api/deposits/savings-transactions/group-collection/batch-approve` | `/api/SavingsGroupCollectionBatchApprove` |
| `/api/finance-approval/deposit/batch/action` | `/api/ApprovalDepositBatchAction` |
| `/api/finance-approval/deposit/action` | `/api/finance-approval/deposit/action` with `item_type: "savings_transaction"` |
| `/api/deposits/savings-transactions/vouchers` | `/api/SavingsTransactionVoucherPost` |

Verify the hosted Laravel build against this release. In an approved session, check `GET /api/auth/me` and `GET /api/auth/financial-capabilities` for the same organization ID. Verify the enabled flow in staging with the same build and valid maker and checker roles: submit cash and bank deposits, check the UTR and posted voucher, decide a group batch once, and confirm an out-of-branch action is denied. A capability response with HTTP `200` may still contain `false` flags.

For the existing tenant transaction table, list results expose `trans_mode_cd` from option group 41 (`1` Cash, `2` Bank Cheque, `3` Bank Transfer, `4` S/B Account, `5` Adjustment), and `trans_mode_desc` from the option table. The legacy `trans_mode` field remains available for codes 1–4 as `CA`, `CQ`, `OL`, and `TR`, respectively. A null stored mode remains null; adjustment has no legacy text equivalent. The separate opening-payment mode is not stored in this table, so `payment_mode_cd` is null.

The balance response's `vouchers_missing` counts posted, unvouchered transactions with a known group-41 mode. Voucher backfill attempts rows with mode codes 1–4 and interest or charge rows with adjustment code 5. It skips null modes because the database does not identify whether they are historical opening balances.

**Ordering:** SavingsTransactionList orders by transaction, account, scheme, voucher, branch and field-officer codes. Codes use natural ascending order before pagination; a record ID breaks ties.

For `SavingsTransactionList`, an active Read grant on the Savings Deposits, Savings Withdrawal, or legacy Savings Transaction menu permits the list. This does not grant Create or Approve. For `SavingsTransactionList`, a non-administrator sees transactions created by their authenticated user ID. Administrators can see all transactions within their selected branch scope. The creator filter is applied in the database before pagination and totals. Transactions whose creator is null are visible to administrators.

New deposits and withdrawals through this API are restricted to Savings (SB) accounts. The shared transaction storage and read/approval endpoints also support Term Deposit (TD) opening transactions and historical records. The transaction type is option group **36** (Deposit Trans Type); this API handles `Opt_Code` **1 Deposit** and **2 Withdrawal**. Each posted transaction updates the account balance in `mst_deposit_account_sb` / `mst_deposit_account_td`. Accounts are maintained by [DepositAccount.md](DepositAccount.md).

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/SavingsTransactionList` | `GET` | `USP_SAVINGS_TRANSACTION_LIST` |
| `/api/SavingsTransactionAdd` | `POST` | `USP_DEPOSIT_ACCOUNT_LIST` (savings type check), then `USP_SAVINGS_TRANSACTION_ADD` |
| `/api/SavingsTransactionApprove` | `POST` | `USP_SAVINGS_TRANSACTION_APPROVE` |
| `/api/SavingsGroupCollectionMembers` | `GET` | `USP_SAVINGS_GROUP_COLLECTION_MEMBERS` |
| `/api/SavingsGroupCollectionDeposit` | `POST` | `USP_SAVINGS_GROUP_COLLECTION_BATCH` and existing savings transaction posting |
| `/api/SavingsGroupCollectionWithdrawal` | `POST` | `USP_SAVINGS_GROUP_COLLECTION_BATCH` and existing savings transaction posting |
| `/api/SavingsGroupCollectionBatch` | `GET` | `USP_SAVINGS_GROUP_COLLECTION_BATCH` |
| `/api/SavingsGroupCollectionBatchApprove` | `POST` | Batch lock, savings approval, voucher and balance procedures |
| `/api/SavingsGroupCollectionBatchList` | `GET` | `USP_SAVINGS_GROUP_COLLECTION_BATCH_LIST` |
| `/api/SavingsCustomerList` | `GET` | `USP_SAVINGS_CUSTOMER_LIST` |
| `/api/SavingsAccountBalance` | `GET` / `POST` | `USP_SAVINGS_ACCOUNT_BALANCE` |
| `/api/SavingsTransactionVoucherPost` | `POST` | `USP_SAVINGS_VOUCHER_BACKFILL` |

| Item | Value |
|------|-------|
| Auth | `Authorization: Bearer {token}` |
| Database | `priomicro_basundhara` (tenant) |
| Table | `trans_savings_transaction` |
| Number series | `mst_code_series` module `savings_transaction` (`ST-0000001`) |
| Audit menu | `SavingsTransaction` |
| Procedure files | `database/procedures/priomicro_basundhara_savings_transaction.sql` (list / add / approve), `priomicro_basundhara_savings_transaction_support.sql` (customers / balance / voucher backfill), `priomicro_basundhara_deposit_account_savings.sql` (`USP_SAVINGS_VOUCHER_POST`) |

### Columns

`Sav_Trans_Id`, `Account_Id`, `Trans_No`, `Trans_Date`, `Effect_Date`, `Trans_Mode_Cd`, `Trans_Type_Cd`, `Trans_Amount`, `Balance_After`, `Ledger_Narration`, `Branch_Id`, `FO_Id`, `Batch_Id`, `Remarks`, `Voucher_Id`, `Tr_Status_Cd`, `Created_By`, `Created_At`, `Approved_By`, `Approved_At`, `UTR_No`

`Sav_Trans_Id` is exposed as `trans_id`. `Branch_Id` is copied from the account.

### Codes

| Field | Values |
|-------|--------|
| `trans_type_cd` (group 36) | `1` Deposit, `2` Withdrawal |
| `trans_mode` | `CA` Cash (default), `CQ` Cheque, `TR` Transfer, `OL` Online |
| `status_cd` (group 48) | `1` Entered (pending approval), `2` Approved (posted), `3` Rejected, `4` Reversed, `5` Deleted |

### Business rules

**Account**
- For `SavingsTransactionAdd`, the account must be a savings account, exist, be **open** (no `closing_date`) and have its SB details set up. A term-deposit or unknown account returns 422 before posting.
- Deposits and withdrawals require application status `2` (Approved, option group 48) and account status `1` (Active, option group 14). An account pending approval returns HTTP `422` for a new ordinary transaction. Balance responses report `can_deposit: false` and `can_withdraw: false` while transactions are blocked.
- Account creation can record its opening payment as a pending transaction. Approve and activate the account before approving the payment. Until then the payment has no balance or voucher effect.

**Dates**
- For form defaults, fetch [`GET /api/auth/business-day`](Auth.md#business-date-and-time) and use `data.business_date` instead of the device clock. It is the tenant server's current date in `Asia/Kolkata`; fetch again after midnight if the form stays open.
- `trans_date` defaults to today and cannot be in the future.
- Backdating needs general setting `AllowPrev` = 1. When the global setting *Maximum Backdate Days* > 0, the date can be at most that many days back.
- The date must fall in the active financial year (`mst_fin_year`) and not before the account / SB / TD start date.
- `effect_date` (value date) defaults to `trans_date`; it must be between the start date and `trans_date`.
- When general setting `DayEnd` = 1, the branch day must be open (`trans_sod_eod`).

**Field officer (`fo_id`)**
- Optional. Must be active staff of the account's branch.
- Field deposits need the scheme's `Field_Coll` enabled; field withdrawals also need general setting `FieldWith` = 1.

**Savings (deposit type 1)**
- Deposit: any amount > 0.
- Withdrawal: the scheme must allow withdrawals (`Withd_Allow`); the amount cannot exceed `Max_Withd_Amt` (when set) or the available balance; it must leave the scheme minimum balance unless the **full** available balance is withdrawn.
- Posted: `Current_Balance` and `Available_Balance` change. A pending withdrawal immediately **holds** the amount (reduces `Available_Balance`); rejection releases it.

**Term deposit opening transactions (deposit type 2)**
- `SavingsTransactionAdd` does not accept TD accounts. TD opening payments use the internal account-opening flow; pending opening transactions may still be listed and approved through these endpoints. The shared procedure retains its TD rules for internal workflows.
- Deposit: only up to the maturity date; the amount must be a multiple of `Inst_Amount`; total deposits (posted + pending) cannot exceed `Inst_Amount × Inst_No`.
- Withdrawal: only on / after the maturity date, up to `Current_Balance`.
- Daily / Recurring deposits: every posted (or approved) deposit marks the earliest open installments of `trans_rd_schedule` as paid. See [TermDepositAccount.md](TermDepositAccount.md#installment-schedule-trans_rd_schedule-daily--recurring-only).

**Maker-checker** (`mst_settings_maker_checker`, see [MakerChecker.md](MakerChecker.md))
- General setting `FinApprv = 1` forces non-cash deposits (e.g. `OL`, `CQ`, `TR`) and term-deposit payments into Pending Approval regardless of amount or auto-approve rule. Cash deposits (`trans_mode = 'CA'`) on active savings (`S/B`) accounts are exempt from the `FinApprv` override and follow `mst_settings_maker_checker` (auto-approving immediately when `Auto_Apprv = 1` or within `Thresold_Limit`). It does not globally force withdrawals; an existing maker-checker rule for type `2` still applies.
- Rule used: `Voucher_Type` = `trans_type_cd` (1 deposit / receipt, 2 withdrawal / payment).
- Amount above `Thresold_Limit` with `Auto_Apprv = 0` is saved as **Entered** / pending approval (`status_cd = 1`, `balance_after = null`). Exception: when `DualAuth_Req = 0` and the maker already has a checker role, it is approved/posted directly (`status_cd = 2`).
- Approve / reject: only users with a role in `Checker_Role_Id` (or an admin role). An eligible maker can approve or reject their own savings transaction, including when `DualAuth_Req = 1`. Approval re-checks the account (status, balance, TD limits) at that moment.
- Current live rule: deposits above **75,000** need approval (role 2). There is no withdrawal rule, so withdrawals post directly.

**Customer (primary holder only)**
- The customer picker (`SavingsCustomerList`) lists only the **primary holder** of a deposit account: `mst_deposit_account.Cust_Id_Primay` with `Cust_Type_Cd` `1` Group (`mst_group`) or `2` Individual (`mst_member`). Joint holders are not listed, and only customers with at least one **open savings** account with SB details are shown.

**Balance**
- Calculated from the approved (posted) transactions only (`status_cd = 2`): **balance = posted deposits − posted withdrawals**.
- SB available balance = balance − pending withdrawals (a pending withdrawal is held until it is approved or rejected). TD available = balance.
- `balance_after` = running balance of the approved rows in passbook order (`trans_date`, then `trans_id`). Pending / rejected rows have `balance_after = null`.
- After every posting (Add with `status_cd = 2`, or Approve) the API re-runs `balance_after` for the whole account and repairs the stored balances (`mst_deposit_account_sb.Current_Balance` / `Available_Balance`, `mst_deposit_account_td.Current_Balance`) if they differ. This keeps backdated transactions correct.
- `SavingsAccountBalance` returns the calculated figures, what can be deposited / withdrawn now, and whether the stored balance matches.

**Voucher** (`trans_vouchers` / `trans_voucher_details`)
- Posted automatically when a transaction is **approved** (on Add when `status_cd = 2`, or on Approve), dated `trans_date`, in the transaction's branch. Entered / rejected transactions get no voucher.
- One voucher per transaction, two lines:

| Trans mode | Voucher type (group 46) | Voucher mode (group 47) | Deposit lines | Withdrawal lines | Number |
|------------|-------------------------|-------------------------|---------------|------------------|--------|
| `CA` Cash | 1 Receipt / 2 Payment | 1 Cash | Dr Cash, Cr Deposit ledger | Dr Deposit ledger, Cr Cash | `RCP-…` / `JV-…` |
| `CQ` Cheque, `OL` Online | 1 Receipt / 2 Payment | 2 Bank | Dr Bank, Cr Deposit ledger | Dr Deposit ledger, Cr Bank | `RCP-…` / `JV-…` |
| `TR` Transfer | 3 Journal | 3 Transfer | Dr Transfer clearing, Cr Deposit ledger | Dr Deposit ledger, Cr Transfer clearing | `JV-…` |

- Ledgers: Cash = setting 101 (`SYS-CASH`), Bank = setting 102 (`SYS-BANK`), Transfer clearing = setting 111 (`SYS-DEP-TRANSFER`). **Deposit ledger** = scheme `Prn_Ledger`; if not set, setting 109 (`SYS-SB-DEPOSIT`) for Savings or setting 112 (`SYS-TD-DEPOSIT`) for Term Deposit. Missing system ledgers are created automatically.
- Narration: e.g. `Savings deposit ST-0000004 - NEW (BR0002/DS-0004/00001)`, `Term deposit withdrawal (transfer) …`.
- A newly posted transaction must have a voucher. If posting returns a note without a voucher ID, Add or Approve returns HTTP `422` and rolls back the transaction and balance changes. A failed approval leaves the transaction pending, including any existing withdrawal hold. A group submission or batch decision rolls back every item on voucher failure.
- A successful posted Add or Approve response includes `voucher_id` and `voucher_no`. A pending deposit or withdrawal succeeds with `status_cd: 1` (Entered) and a null `voucher_id`. The separate voucher backfill endpoint still reports historical rows it could not repair through `voucher_note`.

**Other**
- `ledger_narration` defaults to e.g. `Deposit - Cash`.
- Posted transactions cannot be edited or deleted. Interest, charges, reversal, transfer between accounts and closing (codes 3–7) are not handled here.

---

## 1. SavingsTransactionList

```
GET /api/SavingsTransactionList
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination (default 50, max 200) |
| `trans_id` | int | No | Exact id |
| `account_id` | int | No | Account |
| `member_id` | int | No | Any holder of the account (primary / joint) |
| `group_id` | int | No | Group account |
| `branch_id` | int | No | Branch |
| `fo_id` | int | No | Field officer |
| `deposit_type_cd` | int | No | `1` Savings, `2` Term Deposit |
| `trans_type_cd` | int | No | `1` Deposit, `2` Withdrawal |
| `trans_mode` | string | No | `CA` / `CQ` / `TR` / `OL` |
| `status_cd` (or `status`) | int | No | Group 48: `1` Entered / `2` Approved / `3` Rejected / `4` Reversed / `5` Deleted |
| `from_date` / `to_date` | date | No | `d/m/Y`, on `trans_date` |
| `keyword` (or `search`) | string | No | Trans no, appl no, holder name, primary member / group name or code, SB / TD account no (exact) or ref a/c no |

Sorted by transaction code and related codes in natural ascending order.

Holder names: `primary_name` is the primary holder's name (member or group). For **individual** accounts `member_id` / `member_name` / `member_ref_code` / `member_mobile` are the primary member, and `joint1_member_*` / `joint2_member_*` the joint holders (else `null`); `group_*` is `null`. For **group** accounts `group_id` / `group_name` / `group_ref_code` are filled and the `member_*` fields are `null`.

`account_no` is the running number of the account; `full_account_no` is the printable number (`Branch/Scheme/No`). `credit_amount` / `debit_amount` split `trans_amount` by type (deposit = credit, withdrawal = debit) for passbook columns. `voucher_no` is the posted voucher's number (`null` while pending / rejected).

**Response 200**

```json
{
  "success": true,
  "message": "Transactions retrieved successfully",
  "data": [
    {
      "trans_id": 3,
      "trans_no": "ST-0000003",
      "account_id": 17,
      "appl_no": "DA-2026-00003",
      "holder_name": "DA",
      "account_no": 1,
      "full_account_no": "HO0001/DS-0004/00001",
      "deposit_type_cd": 1,
      "deposit_type_desc": "Savings",
      "scheme_id": 2,
      "scheme_code": "DS-0004",
      "scheme_name": "test 2",
      "cust_type_cd": 2,
      "cust_id_primary": 9043,
      "primary_ref_code": "CUST-2026-0006",
      "primary_name": "DA",
      "member_id": 9043,
      "member_name": "DA",
      "member_ref_code": "CDASDFAS",
      "member_mobile": "8567345242",
      "joint1_member_id": null,
      "joint1_member_name": null,
      "joint2_member_id": null,
      "joint2_member_name": null,
      "group_id": null,
      "group_name": null,
      "group_ref_code": null,
      "trans_date": "13/10/2026",
      "effect_date": "13/10/2026",
      "trans_mode": "TR",
      "trans_mode_desc": "Transfer",
      "trans_type_cd": 1,
      "trans_type_desc": "Deposit",
      "trans_amount": 80000,
      "credit_amount": 80000,
      "debit_amount": 0,
      "balance_after": 82000,
      "ledger_narration": "Deposit - Transfer",
      "branch_id": 1,
      "branch_code": "HO0001",
      "branch_name": "Head Office",
      "fo_id": null,
      "fo_code": null,
      "fo_name": null,
      "remarks": "Approved: verified",
      "voucher_id": 90,
      "voucher_no": "JV-2026-00005",
      "status_cd": 2,
      "status_desc": "Approved",
      "created_by": 1,
      "created_by_name": "admin",
      "created_at": "13/10/2026 18:11:20",
      "approved_by": 2,
      "approved_by_name": "demo.user",
      "approved_at": "13/10/2026 18:11:20"
    }
  ],
  "meta": { "total": 1, "page": 1, "per_page": 50, "last_page": 1, "has_more": false }
}
```

---

## 2. SavingsTransactionAdd

```
POST /api/SavingsTransactionAdd
```

| Field | Type | Required | Rules |
|-------|------|----------|-------|
| `account_id` | int | Yes | Open savings account with SB details; TD accounts are rejected |
| `trans_type_cd` | int | Yes | `1` Deposit, `2` Withdrawal |
| `trans_amount` | number | Yes | > 0, max 2 decimals |
| `trans_mode` | string | No | Deposit: `CA` (Cash, default) or `OL` (Bank Transfer). Withdrawal: `CA`, `CQ`, `TR`, or `OL`. Case-insensitive. |
| `utr_no` | string | Bank Transfer deposit | 1–25 letters, digits, slashes or hyphens; trimmed and uppercased. Cash deposits and withdrawals ignore it. |
| `trans_date` | date | No | `d/m/Y`, default today (see date rules) |
| `effect_date` | date | No | `d/m/Y`, default `trans_date` |
| `fo_id` | int | No | Field officer (staff of the account's branch) |
| `ledger_narration` | string | No | Max 75 |
| `remarks` | string | No | Max 250 |

**Request**

```json
{
  "account_id": 17,
  "trans_type_cd": 1,
  "trans_amount": 5000,
  "trans_mode": "CA",
  "remarks": "first deposit"
}
```

**Response 201** (posted)

```json
{
  "success": true,
  "message": "Deposit of 5,000.00 posted successfully",
  "data": { "trans_id": 1, "trans_no": "ST-0000001", "status_cd": 2, "status_desc": "Approved", "balance_after": 5000, "...": "same fields as list" }
}
```

**Response 201** (sent for approval): `"message": "Deposit of 80,000.00 is above 75,000 and was sent for approval"`, `status_cd = 1`, `balance_after = null`.

**Errors (422 / 404)**

| Message (examples) | Status |
|--------------------|--------|
| `Only savings accounts can be used for savings transactions` | 422 |
| `Account details (SB / TD) are not set up yet for this account` | 422 |
| `Freezed account: no deposit or withdrawal is allowed` | 422 |
| `Backdated transactions are not allowed` | 422 |
| `Insufficient available balance (available 0.00)` | 422 |
| `Withdrawal must leave the minimum balance of 1,000.00 (or withdraw the full available balance 5,000.00)` | 422 |
| `Field collection is not enabled for this deposit scheme` | 422 |

---

## 3. SavingsTransactionApprove

Approves (`2` Approved) or rejects (`3` Rejected) an **Entered** (`1`) transaction.

Approval requires the account to be Approved and Active. A blocked transaction remains pending and can be rejected by an authorized checker.

```
POST /api/SavingsTransactionApprove
```

| Field | Type | Required | Rules |
|-------|------|----------|-------|
| `trans_id` | int | Yes | Transaction with `status_cd = 1` (Entered) |
| `approve` | bool | Yes | `true` approve and post, `false` reject |
| `remarks` | string | When rejecting | Max 200. Appended to remarks as `Approved: …` / `Rejected: …` |

**Request**

```json
{ "trans_id": 3, "approve": true, "remarks": "verified" }
```

**Response 200**

```json
{
  "success": true,
  "message": "Deposit of 80,000.00 approved and posted",
  "data": { "trans_id": 3, "status_cd": 2, "status_desc": "Approved", "balance_after": 82000, "approved_by_name": "demo.user", "...": "same fields as list" }
}
```

**Errors**

| Message | Status |
|---------|--------|
| `Transaction not found` | 404 |
| `Only pending transactions can be approved or rejected (this one is posted)` | 422 |
| `Rejection reason is required` | 422 |
| `You do not have a checker role to approve or reject this transaction` | 403 |

---

## 4. SavingsCustomerList

Customer picker for the transaction screen. Returns only **primary holders** (`mst_deposit_account.Cust_Id_Primay`) with at least one open savings account with SB details, each with their savings accounts. Paginated by **customer**.

```
GET /api/SavingsCustomerList
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination by customer (default 50, max 200) |
| `cust_type_cd` | int | No | `1` Group, `2` Individual (option group 34) |
| `deposit_type_cd` | int | No | The endpoint always applies `1` (Savings); other values are ignored. |
| `branch_id` | int | No | Account branch (also filters the accounts shown; branch users are scoped to their own branch) |
| `keyword` (or `search`) | string | No | Customer id (exact), member / group name, ref code, mobile, full account no, appl no, holder name |
| `exact_account_no` | string | No | Exact trimmed case-insensitive match on `full_account_no` or `appl_no` (leading zeros preserved) |
| `match_mode` | string | No | `exact`, `substring`, or `contains`; when `exact` is sent without `exact_account_no`, `keyword` matches exact account/application number |

Sorted by customer name. All matching open accounts of a customer are returned, even if the keyword matched only one of them.

**Response 200**

```json
{
  "success": true,
  "message": "Customers retrieved successfully",
  "data": [
    {
      "cust_type_cd": 1,
      "cust_type_desc": "Group",
      "cust_id": 4,
      "member_id": null,
      "group_id": 4,
      "group_name": "NEW",
      "group_code": "GRP-00004",
      "ref_code": null,
      "name": "NEW",
      "mobile_no": null,
      "branch_id": 2,
      "accounts": [
        {
          "account_id": 19,
          "full_account_no": "BR0002/DS-0004/00001",
          "appl_no": "DA-2026-00004",
          "holder_name": "NEW",
          "deposit_type_cd": 1,
          "deposit_type_desc": "Savings",
          "scheme_id": 2,
          "scheme_code": "DS-0004",
          "scheme_name": "test 2",
          "prod_type_cd": 2,
          "prod_type_desc": "Group",
          "branch_id": 2,
          "branch_code": "BR0002",
          "branch_name": "Salt Lake Branch",
          "status_cd": 1,
          "status_desc": "Active",
          "current_balance": 150,
          "available_balance": 150,
          "min_balance": 1000,
          "withd_allow": true,
          "max_withd_amt": null,
          "inst_amount": null,
          "inst_no": null,
          "maturity_date": null,
          "maturity_amt": null,
          "pending_count": 0
        }
      ]
    }
  ],
  "meta": { "total": 2, "page": 1, "per_page": 50, "last_page": 1, "has_more": false }
}
```

`group_id`, `group_name`, and `group_code` identify the account holder for a group customer (`cust_type_cd = 1`). For an individual customer (`cust_type_cd = 2`), they identify the latest active group membership with no exit date, or are null when there is no current group. `group_code` is the group's `Group_Code`. For `SavingsTransactionList`, filter by `group_id` for a group customer and `member_id` for an individual. `inst_amount`, `inst_no`, `maturity_date` and `maturity_amt` are null for savings accounts. `pending_count` counts transactions waiting for approval.

---

## 5. SavingsAccountBalance

Balance of one account calculated from its transactions, plus what can be deposited / withdrawn now.

```
GET  /api/SavingsAccountBalance?account_id=19
POST /api/SavingsAccountBalance   { "account_id": 19, "recalculate": true }
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `account_id` | int | Yes | Deposit account |
| `recalculate` | bool | No | **POST only.** `true` re-runs `balance_after` of the posted rows and repairs the stored SB / TD balance if it differs (audited). GET never changes data. |

**Response 200**

```json
{
  "success": true,
  "message": "Balance is correct",
  "data": {
    "account_id": 19,
    "deposit_type_cd": 1,
    "full_account_no": "BR0002/DS-0004/00001",
    "holder_name": "NEW",
    "status_cd": 1,
    "is_closed": false,
    "start_date": "29/10/2026",
    "total_deposits": 150,
    "total_withdrawals": 0,
    "deposit_count": 2,
    "withdrawal_count": 0,
    "pending_deposits": 0,
    "pending_withdrawals": 0,
    "pending_count": 0,
    "current_balance": 150,
    "available_balance": 150,
    "stored_current_balance": 150,
    "stored_available_balance": 150,
    "is_balanced": true,
    "balance_repaired": false,
    "running_rows_fixed": 0,
    "min_balance": 1000,
    "max_withd_amt": null,
    "can_deposit": true,
    "can_withdraw": true,
    "withdrawable_amount": 150,
    "max_partial_withdrawal": 0,
    "inst_amount": null,
    "inst_no": null,
    "total_principal": null,
    "deposit_remaining": null,
    "maturity_date": null,
    "maturity_amt": null,
    "last_trans_date": "29/10/2026",
    "vouchers_missing": 0
  }
}
```

| Field | Meaning |
|-------|---------|
| `current_balance` | Posted deposits − posted withdrawals |
| `available_balance` | SB: `current_balance` − pending withdrawals. TD: `current_balance` |
| `stored_*` / `is_balanced` | Balance saved on the SB / TD row, and whether it matches the calculation (values before repair) |
| `balance_repaired` / `running_rows_fixed` | After `recalculate`: whether the stored balance was fixed, and how many `balance_after` values changed |
| `can_deposit` | Open and not Freezed; TD also on / before maturity with `deposit_remaining` > 0 |
| `can_withdraw` | SB: status allows withdrawal, scheme `withd_allow`, balance > 0. TD: on / after `maturity_date` |
| `withdrawable_amount` | Largest allowed withdrawal (full available balance, capped by `max_withd_amt`) |
| `max_partial_withdrawal` | SB: largest withdrawal that still leaves `min_balance` (any amount between this and `withdrawable_amount` is rejected, except exactly the full balance) |
| `total_principal` / `deposit_remaining` | TD: `inst_amount × inst_no`, and how much can still be deposited (minus pending deposits) |
| `vouchers_missing` | Posted transactions awaiting a voucher. Historical opening balance entries are ledger-only. |

**Errors:** `Deposit account not found` (404), `Account details (SB / TD) are not set up yet for this account` (422).

---

## 6. SavingsTransactionVoucherPost

Posts the missing vouchers of **posted** transactions (`voucher_id` null), oldest first, with the same rules as automatic posting. Use it for transactions posted before vouchers existed, or when a voucher failed (e.g. the financial year was missing). Transactions that already have a voucher are skipped, so it is safe to repeat.

```
POST /api/SavingsTransactionVoucherPost
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `trans_id` | int | One of the two | One transaction |
| `account_id` | int | One of the two | All posted transactions of the account |

**Response 200**

```json
{
  "success": true,
  "message": "2 of 2 voucher(s) posted",
  "data": [
    { "trans_id": 15, "trans_no": "ST-0000002", "account_id": 19, "trans_date": "29/10/2026", "trans_type_cd": 1, "trans_mode": "CA", "trans_amount": 100, "voucher_id": 99, "voucher_no": "RCP-00007", "voucher_note": null }
  ]
}
```

Rows with `voucher_id = null` could not be posted; `voucher_note` says why. Empty `data` → `"No posted transaction without a voucher"`.

---

## Frontend UI/UX guide

**Deposit / Withdrawal screen**
1. Pick the customer with `GET /api/SavingsCustomerList?keyword=…` (debounced search; the API returns savings accounts only). Show name, type (Group / Individual), ref code and mobile. Only primary holders appear.
2. Pick one of the customer's `accounts` (show `full_account_no`, scheme, product, status and `current_balance`). Skip this step when there is only one account.
3. Load `GET /api/SavingsAccountBalance?account_id=…` and show the balance card: current / available balance, pending amount and minimum balance.
4. Toggle **Deposit / Withdrawal** (`trans_type_cd` 1 / 2, labels from `GET /api/ApplOptionsList?opt_grp_id=36`). Disable Deposit when `can_deposit = false` and Withdrawal when `can_withdraw = false`.
5. Amount: for SB withdrawals allow up to `max_partial_withdrawal`, or exactly `withdrawable_amount` (offer a "Withdraw full balance" button).
6. For deposits, load active options with `GET /api/ApplOptionsList?opt_grp_id=41`, keep `opt_code` 1 and 3, and map 1 → `CA` (Cash), 3 → `OL` (Bank Transfer). Show only active options. Withdrawal modes retain the existing list. Then collect the optional date, field officer, narration and remarks.
7. Submit `SavingsTransactionAdd`. On success, show the returned message and voucher number for status `2` (Approved), or “Sent for approval” for status `1` (Entered), then reload the balance card. On HTTP `422`, show the returned error and retain the form values. A voucher failure does not create a new posted transaction.

**Approval queue**
- `GET /api/SavingsTransactionList?status_cd=1` for checkers. Approve / Reject buttons call `SavingsTransactionApprove`; Reject opens a reason box (required).
- An eligible checker can act on their own savings transaction rows.

**Passbook / statement**
- `GET /api/SavingsTransactionList?account_id={id}&status_cd=2&from_date=…&to_date=…`. Show `trans_date`, `trans_no`, `trans_type_desc`, `trans_mode_desc`, `credit_amount`, `debit_amount`, `balance_after` and `voucher_no`. For chronological passbook order, use the member ledger APIs; reversing this code-ordered list does not guarantee chronological order.
- When `vouchers_missing > 0` on the balance card, show a "Post missing vouchers" action (`SavingsTransactionVoucherPost` with `account_id`) to accounts users.
- To list a customer's transactions, use `member_id` for an individual or `group_id` for a group account holder. The `member_id` filter also matches joint holders.

## Group savings collection

Use these APIs to collect deposits or issue withdrawals for several group members in one submission. Each line uses the member's own individual savings account. The server saves every transaction under one `batch_id` and rolls back the whole submission if a member or account fails validation. These endpoints use the Savings Collection menu. Listing members and reading a batch require Read. Submitting a batch requires Create.

### Load the member grid

```http
GET /api/SavingsGroupCollectionMembers?group_id=4
```

Use `serial_no`, `member_no`, and `member_name` for the grid. Display the selected account's `available_balance` and give the operator an amount input. If the member has several accounts, show an account selector. Disable entry when `accounts` is empty. The list includes current active members in natural member-code order. An eligible account is an approved, active, open individual savings account with an SB detail row in the group's branch. Both batch endpoints recheck these conditions before posting.

```json
{
  "success": true,
  "message": "Savings group members retrieved",
  "data": {
    "group_id": 4,
    "members": [
      {
        "serial_no": 1,
        "member_id": 16,
        "member_no": "MEM-00016",
        "member_name": "Example Member",
        "accounts": [
          {
            "account_id": 27,
            "account_no": "SB-00027",
            "available_balance": "500.00",
            "scheme_name": "Passbook Savings",
            "prod_type_cd": 1
          }
        ]
      }
    ]
  }
}
```

The group member picker and new group deposit and withdrawal submissions accept only approved, open, active individual passbook savings accounts. The account must be individually owned, have a savings detail row, and belong to a savings scheme with `Deposit_Type_Cd = 1` and `Prod_Type_Cd = 1` (Individual, option group 5). Current and group savings schemes are excluded. Members without an eligible account remain visible with `accounts: []`. Existing batch detail and idempotent request replay remain available.

Each eligible account also returns `scheme_name` and `prod_type_cd`. In the portal, label the selector **Passbook savings account**, show the account number and scheme name, and show **No eligible passbook savings account** when `accounts` is empty. Disable the member’s amount entry until an account is selected. The portal proxy must forward the backend response and the portal must implement these labels; this Laravel repository does not contain the portal UI.

Bank Transfer deposits require `utr_no`. For group deposits, send one batch-level `utr_no`; it is saved on each transaction and its receipt voucher. The batch details return each item’s `utr_no` and a header `utr_no` when all items have the same value. Include UTR in the normal list keyword search.

Use active `GET /api/ApplOptionsList?opt_grp_id=41` options 1 (Cash → `CA`) and 3 (Bank Transfer → `OL`) for the group deposit mode selector. The backend rejects other deposit modes and disabled options for individual and group submissions. Existing retries of a saved group batch remain valid. Historical list filters still accept all stored modes.

### Submit deposits or withdrawals

| Action | Endpoint |
| --- | --- |
| Deposit | `POST /api/SavingsGroupCollectionDeposit` |
| Withdrawal | `POST /api/SavingsGroupCollectionWithdrawal` |

Both endpoints accept the same request. Send 1–200 rows with positive amounts up to `99999999.99` and at most two decimal places. Leave unselected members out of `items`. Each member and account may appear once per batch. Supply a UUID as `request_id` and reuse it for retries with the same data. The API returns the existing batch with HTTP `200` on a matching retry. Reusing the UUID with changed data returns HTTP `409`.

```json
{
  "group_id": 4,
  "request_id": "041d3010-d8fc-45a8-9e34-bf91f07bd929",
  "trans_mode": "CA",
  "items": [
    { "member_id": 16, "account_id": 27, "amount": "100.00" },
    { "member_id": 21, "account_id": 34, "amount": "150.00" }
  ]
}
```

Optional shared fields are `trans_mode` (for deposits `CA` Cash or `OL` Bank Transfer, defaults to cash; for withdrawals `CA`, `CQ`, `TR`, or `OL`), `trans_date`, `effect_date`, `fo_id`, `ledger_narration` (75 characters), and `remarks` (250 characters). Dates use the API's usual day/month/year format. The standard savings procedure checks account status, dates, balance limits, field collection setup, and approval. For withdrawals it also checks whether withdrawals are enabled, the available balance after any existing holds, and the scheme's withdrawal and minimum-balance rules.

A newly saved batch returns HTTP `201`. Each item has its own transaction and approval status (option group `48`: `1` Entered / pending approval, `2` Approved / posted, `3` Rejected). Pending withdrawals reserve available funds through the existing posting rules. Checkers decide the entire pending batch through `SavingsGroupCollectionBatchApprove`. Use the batch lookup to refresh statuses after the decision.

```http
GET /api/SavingsGroupCollectionBatch?batch_id=12
```

```json
{
  "success": true,
  "message": "Savings collection batch retrieved",
  "data": {
    "batch_id": 12,
    "group_id": 4,
    "trans_type_cd": 1,
    "approval_scope": "batch",
    "pending_count": 1,
    "items": [
      {
        "member_id": 16,
        "account_id": 27,
        "trans_id": 83,
        "trans_no": "ST-00083",
        "status_cd": 1,
        "can_approve": false,
        "amount": "100.00",
        "balance_after": null,
        "voucher_id": null
      }
    ]
  }
}
```

| HTTP status | Meaning |
| --- | --- |
| `403` | The user lacks menu or branch access. |
| `404` | The group or batch is unavailable in the user's branch scope. |
| `409` | The request UUID is already associated with another submission. |
| `422` | Input, membership, ownership, a savings rule, or voucher posting failed. For row-level posting failures, `errors` includes the member and account IDs and the failing amount key such as `items.1.amount`. The entire submission rolls back. |

### Batch decision

`POST /api/SavingsGroupCollectionBatchApprove` requires Savings Collection Read and Approve. The Deposit Approval page can use `POST /api/ApprovalDepositBatchAction` with Deposit Approval Read and Approve.

```json
{"batch_id":12,"approve":true}
```

To reject, send `"approve":false` and a nonblank `remarks` of up to 250 characters. The action locks the batch and decides all remaining pending items in one tenant transaction. An approval posts a voucher for each pending transaction. Any item failure rolls back the entire decision and returns its transaction, member, and account IDs in `errors` for validation failures. A batch with no pending items returns `409`. Successful responses use the same detail shape, with updated statuses.

Batch details return `approval_scope: "batch"`, `pending_count`, and `can_approve: false` on every item. Render the batch decision buttons using the page’s Approve grant and pending count. Hide row decision buttons. Single-transaction actions reject both direct and legacy batch items with HTTP `422`.

The group procedure retains its nine arguments and adds the internal `LOCK` action. `USP_SAVINGS_TRANSACTION_APPROVE` now takes a seventh argument, the internal batch ID. The Laravel service binds SQL NULL on the individual path. Deploy the two routine definitions with the updated service.

### Database setup

Apply `database/migrations/2026_12_05_savings_group_collection_batch.sql` before deploying `USP_SAVINGS_GROUP_COLLECTION_MEMBERS` and `USP_SAVINGS_GROUP_COLLECTION_BATCH` from `database/procedures/priomicro_basundhara_savings_transaction_support.sql`. The migration renames the older `trans_savings_collection_batch` header to `trans_savings_transaction_batch` when present, preserving batch IDs and request keys.

`trans_savings_transaction_batch` stores the batch date, database creation time, UUID, request fingerprint, and batch metadata. Each new group deposit or withdrawal links the individual transaction through `trans_savings_transaction.Batch_Id`. Older batches remain available through their existing `trans_savings_transaction_bulk` links, including for request retries. Apply `database/migrations/2026_12_07_savings_transaction_batch_columns.sql` on installations missing the batch date and direct link columns.

### Batch dropdown and group history

`GET /api/SavingsGroupCollectionBatchList?group_id=4&trans_type_cd=1&from_date=01/12/2026&to_date=07/12/2026&page=1&per_page=50` returns summaries in `data` and pagination in top-level `meta`. Filters are optional. Date bounds are inclusive on transaction date. `keyword` searches batch ID, request UUID, group name or code, and transaction number. Order is newest transaction date first, with highest batch ID first for ties. Each row contains `batch_id`, `group_id`, `group_code`, `group_name`, `branch_id`, `trans_type_cd`, `trans_date`, `created_at`, `member_count`, `total_amount` as a decimal string, and `posted_count`, `pending_count`, and `rejected_count`. Use the existing batch detail endpoint for the selected ID.

`GET /api/SavingsTransactionList?collection_group_id=4&from_date=01/12/2026&to_date=07/12/2026&page=1&per_page=50` returns individual savings transactions attributed to the group saved on the batch, even after a member moves to a different group. Use `batch_id` and `collection_group_id` on the rows. Use `group_id` for accounts held by a group. Both new reads require Savings Collection Read and respect the caller’s branch scope.

The transaction-list procedure now takes `p_collection_group_id` as its sixteenth argument. Existing API clients can omit `collection_group_id`; the service passes SQL NULL.

The backend opens a tenant transaction before reserving the batch and commits after posting and linking all items. The existing add, balance, voucher, and approval procedures continue to own their transaction rules.
