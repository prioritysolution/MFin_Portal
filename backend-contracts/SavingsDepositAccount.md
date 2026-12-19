# Savings Deposit Account API (SB)

The `DepKycReq` general setting controls verified KYC for all new deposit accounts. When enabled, the primary customer needs an active, verified, unexpired KYC document. Individual customers also need verified, unexpired documents for each enabled `PanReq`, `UidReq`, and `VoterReq` setting, and every joint holder needs an active, verified, unexpired KYC document. Group customers need an active, verified, unexpired group KYC document. The API returns HTTP 422 when the requirement is unmet. When disabled, KYC does not block deposit account creation.

**Ordering:** The deposit product/scheme list orders by scheme code, with product option order as a tie-breaker. Codes use natural ascending order before pagination; a record ID breaks ties.

Savings charge configuration and the staged posting contract are documented in the [deposit charge band cutover](DepositSlabChargesCutover.md).

Opens and maintains **savings (SB) accounts** of an individual member or a group: create, edit, list, view the SB account details, activate / deactivate (status), and close.

The opening flow on the frontend is:

**Product type** (`mst_appl_options`, `Opt_Grp_Id = 5`) → **Scheme** (`mst_deposit_scheme` where `Prod_Type_Cd` = the selected product type) → **Customer** → **SB details** (opening deposit, rate, account no).

Term deposits (Daily / Recurring / Fixed / Reinvestment / MIS) use the same endpoints with `deposit_type_cd = 2`. They are documented in [TermDepositAccount.md](TermDepositAccount.md).

| Item | Value |
|------|-------|
| Base URL | `http://116.193.129.229:8080/api` |
| Auth | `Authorization: Bearer {token}` |
| Headers | `Accept: application/json`, `Content-Type: application/json` (POST) |
| Database | `priomicro_basundhara` (tenant) |
| Date format | `d/m/Y` (send and receive) |
| Audit menu | `DepositAccount` |

## Tables

| Table | What is stored | Written by |
|-------|----------------|------------|
| `mst_deposit_account` | Account master: application, scheme, holders, operation mode, branch / FO, application status, closing | Add / Edit / Status / Close |
| `mst_deposit_account_sb` | SB details: start date, account no, ref / CBS no, rate, opening deposit, current / available balance | Add / Edit (`sb` block) |
| `mst_deposit_account_sb_bulk` | Member-wise rows of a **group** savings account | Automatic (Add / Edit / Status / MemberSync) |
| `mst_deposit_account_nominee` | Nominees | [DepositNominee](DepositNominee.md) (returned by View) |
| `mst_deposit_account_signatory` | Signatories | [DepositSignatory](DepositSignatory.md) (returned by View) |
| `trans_savings_transaction` | Opening deposit and later deposits / withdrawals | Opening deposit here; others via [SavingsTransaction](SavingsTransaction.md) |
| `trans_vouchers` / `trans_voucher_details` | Accounting voucher of every posted deposit / withdrawal | Automatic |

## Endpoints

| # | Endpoint | Method | Use |
|---|----------|--------|-----|
| 1 | `/DepositProductSchemeList?deposit_type_cd=1` | `GET` | Product types (group 5) with their schemes |
| 2 | `/DepositAccountList?deposit_type_cd=1` | `GET` | Savings account list (paginated, filters) |
| 3 | `/DepositAccountView` | `GET` | SB account details page in one call |
| 4 | `/DepositAccountAdd` | `POST` | Open a savings account (+ SB details + opening deposit) |
| 5 | `/DepositAccountEdit` | `POST` | Edit account / SB details |
| 6 | `/DepositAccountStatus` | `POST` | Activate / Deactivate / other status |
| 7 | `/DepositAccountClose` | `POST` | Close the account (zero balance) |
| 8 | `/DepositAccountMemberList` | `GET` | Member-wise rows of a group savings account |
| 9 | `/DepositAccountMemberSync` | `POST` | Add group members who joined later |

Every response uses the standard envelope:

```json
{ "success": true, "message": "…", "data": { } }
```

Paginated lists also return `meta`: `{ "total", "page", "per_page", "last_page", "has_more" }`.

Errors look like `{ "success": false, "message": "…" }`. Laravel validation errors (`422`) also include `errors: { "field": ["message"] }`, and nested fields use dot keys such as `sb.payment_mode_cd`. See [Errors](#errors).

---

## Dropdown codes (`mst_appl_options`)

Load each dropdown with `GET /api/ApplOptionsList?opt_grp_id={group}`. Only **active** options are accepted. List and View responses already contain the matching `*_desc` labels.

| Request field | `Opt_Grp_Id` | Codes |
|---------------|--------------|-------|
| `deposit_type_cd` | 3 | `1` Savings, `2` Term Deposit |
| `prod_type_cd` | **5** | `1` Individual, `2` Group, `3` Current |
| `cust_type_cd` | 34 | `1` Group, `2` Individual |
| `op_mode_cd` | 9 | `1` Single, `2` Jointly, `3` Either Or Survivor, `4` Any 2 Or 3, `5` Authorised Signatory |
| `special_catg_cd` | 11 | `1` Normal, `2` Senior Citizen, `3` Widow, `4` Physically Challenged, `5` Army Personnel, `6` Others |
| `status_cd` | 14 | `1` Active, `2` Inoperative, `3` Dormant, `4` Freezed, `5` Stop Withdrawal, `6` Stop Interest, `7` KYC Pending |
| `sb.payment_mode_cd` | 41 | `1` Cash, `3` Bank Transfer |
| Scheme interest type (read only) | 12 | `1` Daily Product Basic, `2` Monthly Product Basic, `3` Simple, `4`–`7` compound |
| Scheme interest payout (read only) | 10 | `1` Monthly, `2` Quarterly, `3` Half Yearly, `4` Yearly |
| Voucher type (read only) | 46 | `1` Receipt, `2` Payment, `3` Journal |
| Voucher mode (read only) | 47 | `1` Cash, `2` Bank, `3` Transfer |

---

## Business rules

### Product type and scheme
- The product type is `mst_deposit_scheme.Prod_Type_Cd`, coded in option group **5** for savings.
- The frontend shows the product types first, then **only** the schemes of the chosen product type (endpoint 1).
- `prod_type_cd` is optional on Add / Edit. When it is sent, it must be an active group-5 option and must equal the scheme's product type. Otherwise the API returns `422` *Selected scheme does not belong to product type Individual (scheme product type: Group)*.
- `scheme_id` must be an **active** savings scheme. `deposit_type_cd` is taken from the scheme; if it is sent, it must match.
- The customer type must suit the product type. This is always checked against the scheme:

| SB product type | Allowed customer |
|-----------------|------------------|
| `1` Individual | `cust_type_cd = 2` (member) only |
| `2` Group | `cust_type_cd = 1` (group) only |
| `3` Current | either |

  On Edit the rule is skipped while the scheme and customer type stay unchanged, so accounts opened earlier keep working.
- A customer can have only **one open account per savings scheme**.

### Application
- `appl_date` is required. It cannot be in the future or before the member's joining date / the group's formation date.
- `appl_no` is optional and unique (stored uppercase). Leave it blank to generate a number from `savings_application` (for example `SA-000001`). On edit, a blank value keeps the current number.

### Customer and holders
- **Group** (`cust_type_cd = 1`): `cust_id_primary` = `mst_group.Group_Id` (active group). No joint holders, and `nom_regd` is not allowed.
- **Individual** (`cust_type_cd = 2`): `cust_id_primary`, `cust_id_joint1` and `cust_id_joint2` are `mst_member.Member_Id` values. All must be active and different. Joint holder 2 needs joint holder 1.
- `holder_name` is optional. Left blank, it is built from the holder names, e.g. `Asha Das & Chitra Sen`. On Edit, changing a holder without sending `holder_name` rebuilds it.

| `op_mode_cd` | Joint holders required |
|--------------|------------------------|
| `1` Single | none allowed |
| `2` Jointly, `3` Either Or Survivor | at least joint holder 1 |
| `4` Any 2 Or 3 | joint holder 1 **and** 2 |
| `5` Authorised Signatory | no rule (signatories are kept in `mst_deposit_account_signatory`) |

- Special categories `2`–`5` are for individual accounts only. Senior Citizen (`2`) needs the primary member to be 60 or older on `appl_date`.
- `branch_id` defaults to the customer's branch and must equal it; the branch must be active. `fo_id` is optional and must be active staff of that branch. On Add it defaults to the customer's FO.

### Account number
- `full_account_no` for a new savings account comes from the tenant's `savings_account` Code Series (for example `SB-000001`). It is allocated once the SB row is saved, searchable in the list, and retained on subsequent edits and status changes. Existing account numbers remain unchanged.
- The series must be active and configured. Missing, inactive, oversized or repeating series codes cause the save to fail and roll back. Occupied codes are skipped; counter advances commit or roll back with the account. Application numbers (`appl_no`) remain separate.
- `sb.ref_ac_no` (optional) is unique across SB and TD accounts. `sb.cbs_ac_no` (optional) is unique.

### SB details (`sb` block → `mst_deposit_account_sb`)
- On Add the SB row is **always** created. The `sb` block itself is optional because every field has a default.
- `start_date` defaults to `appl_date`. It cannot be before `appl_date` or in the future.
- `roi` defaults to the scheme's `roi_percent`.
- `current_balance` and `available_balance` change only through transactions.
- Once the account has transactions or a non-zero balance, the start date, account number and opening deposit are locked.

### Opening deposit
- When `sb.opening_deposit > 0` and the account has **no transactions yet**, the API posts it as the first **Deposit** in `trans_savings_transaction`:
  - `trans_date` = today, `effect_date` = SB start date, narration *Opening deposit*, `remarks` = `sb.remarks`.
  - Use `sb.payment_mode_cd` `1` for Cash (default, transaction mode `CA`) or `3` for Bank Transfer (transaction mode `OL`). Bank Transfer requires `sb.utr_no`. The UTR is retained while approval is pending and copied to `trans_vouchers.UTR_No` when the receipt posts.
- This runs on Add, or on Edit when the SB row is created or `sb.opening_deposit` is sent.
- All [SavingsTransaction](SavingsTransaction.md) rules apply: active financial year, **branch day open** (Start of Day done), and maker-checker (deposits above the threshold become **Pending Approval**).
- If the deposit is rejected by these rules, **nothing is saved** and the API returns `422` *Opening deposit: Branch day is not open for the transaction date …*.
- `data.opening_transaction` describes the posted deposit (`null` when there was none).

### Vouchers (`trans_vouchers` / `trans_voucher_details`)

| Transaction | `Vou_Type_Cd` (group 46) | Debit | Credit |
|-------------|--------------------------|-------|--------|
| Deposit / opening deposit | `1` Receipt | Cash (setting 101) / Bank (setting 102) | Savings deposit ledger |
| Withdrawal | `2` Payment | Savings deposit ledger | Cash / Bank |

- The savings deposit ledger is the scheme's `Prn_Ledger` when active, else setting **109** (system ledger `SYS-SB-DEPOSIT`, created when missing).
- `Vou_Mode_Cd` (group 47): `CA` → `1` Cash; `CQ` / `OL` → `2` Bank. Transfers (`TR`) are left to the accounts module.
- Vouchers are created Approved (`Vou_Status_Cd = 2`, group 48) and numbered from the configured `voucher_receipt`, `voucher_payment`, or `voucher_journal` series according to voucher type. Tenants without a `voucher_receipt` row use the legacy `receipt` series.
- When the account and opening payment are both pending, approve the account once in Deposit Approval. The same action posts the opening payment and its voucher. If voucher posting fails, both stay pending. For an opening payment that would post immediately, voucher failure rolls back the account creation.
- Bank receipts use the active bank ledger mapped in global setting `102`. If the mapping is absent and the tenant has exactly one active bank ledger, the receipt uses that ledger.

### Group savings members (`mst_deposit_account_sb_bulk`)
- Used only when setting `GrpIndvSb = 1` (Settings → General), and only for **group** savings accounts.
- One row is added per **current** member of the group (`mst_member_group`, active, no exit date):
  - `open_date` = the later of the SB start date and the member's join date.
  - `current_balance` starts at 0.
- `ac_status_cd` follows the account status. Members who left the group get `2` Inoperative. Rows are never deleted.
- Rows are re-synced on every Edit and Status change, or on demand with `DepositAccountMemberSync`.

### Status: Activate / Deactivate
- On Add, the tenant’s finance approval setting determines the initial operational status. Later changes go through **DepositAccountStatus** or **FinanceApprovalAction**.
- **Activate** = `status_cd 1` (needs an active branch). **Deactivate** = `2` Inoperative. `3` Dormant, `4` Freezed, `5` Stop Withdrawal, `6` Stop Interest are also allowed. Status `7` is assigned by the approval workflow.
- Effect on transactions: `4` Freezed allows nothing; `2`, `3`, `5` and `7` allow deposits only.
- `is_active` = `status_cd = 1` and the account is not closed.

### Closing
- Closing sets `closing_date` and `closing_reason`; the status stays as it is. A closed account is read-only.
- It requires an open account that is not Freezed, a reason, a closing date between `appl_date` and today, and a **zero balance**.

### Edit locks
- Scheme, deposit type, customer type and primary customer cannot change once the SB row or transactions exist.
- An unchanged scheme / branch / FO / customer is accepted on Edit even if it has since become inactive.

---

## 1. DepositProductSchemeList

Product types with their schemes, for the **Product type** picker and the dependent **Scheme** picker.

```
GET /api/DepositProductSchemeList?deposit_type_cd=1
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `deposit_type_cd` | int | No | `1` Savings (default, option group 5) |
| `prod_type_cd` | int | No | Only this product type |
| `is_active` | int | No | `1` active schemes (default), `0` inactive, `-1` all |

```bash
curl -X GET "http://116.193.129.229:8080/api/DepositProductSchemeList?deposit_type_cd=1" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json"
```

### Success `200`

```json
{
  "success": true,
  "message": "Deposit products retrieved successfully",
  "data": [
    { "deposit_type_cd": 1, "deposit_type_desc": "Savings", "opt_grp_id": 5, "prod_type_cd": 1, "prod_type_desc": "Individual", "schemes": [] },
    {
      "deposit_type_cd": 1,
      "deposit_type_desc": "Savings",
      "opt_grp_id": 5,
      "prod_type_cd": 2,
      "prod_type_desc": "Group",
      "schemes": [
        {
          "scheme_id": 2,
          "scheme_code": "DS-0004",
          "scheme_name": "test 2",
          "roi_percent": 12,
          "intt_type_cd": 2,
          "intt_type_desc": "Monthly Product Basic",
          "intt_payout_cd": 1,
          "intt_payout_desc": "Monthly",
          "min_balance": 1000,
          "withd_allow": true,
          "max_withd_amt": null,
          "inop_days": 30,
          "field_coll": true,
          "is_active": true
        }
      ]
    },
    { "deposit_type_cd": 1, "deposit_type_desc": "Savings", "opt_grp_id": 5, "prod_type_cd": 3, "prod_type_desc": "Current", "schemes": [] }
  ]
}
```

- Every active product type is returned, even when it has no schemes (`schemes: []`). Disable those in the UI.
- Equivalent separate calls: `GET /api/ApplOptionsList?opt_grp_id=5` and `GET /api/DepositSchemeList?deposit_type_cd=1&prod_type_cd={code}&is_active=1`.

---

## Loan disbursement savings selection

`DepositAccountList` returns `appl_status_cd` and `operational_status_cd` as nullable integers. Existing `status_cd` remains the operational-status alias and `is_active` retains its prior meaning. Select candidates only when `deposit_type_cd=1`, `appl_status_cd=2`, `operational_status_cd=1`, `closing_date=null`, and the loan borrower has the same `cust_type_cd` and `cust_id_primary` as the account; an S/B detail row must exist. The `member_id` filter can also return joint accounts, so it alone does not prove ownership. Null status means unknown (including older routine deployments). The disbursement procedure rechecks all conditions at posting.

## 2. DepositAccountList

The tenant procedure `USP_DEPOSIT_ACCOUNT_LIST` takes four trailing arguments beyond the base 17: two for the field-agent installment list and two for exact account lookup (`p_exact_account_no`, `p_match_mode`). Existing non-agent callers bind `NULL` for unused trailing parameters; deploy the updated routine and application caller together. See [the field-agent collection guide](../appapidoc/LoanAndDepositCollections.md).

```
GET /api/DepositAccountList?deposit_type_cd=1
```

Always send `deposit_type_cd=1` on the savings screens. All other filters are optional.

| Query | Type | Description |
|-------|------|-------------|
| `page` / `per_page` | int | Pagination (default 50, max 200) |
| `deposit_type_cd` | int | `1` Savings |
| `prod_type_cd` | int | Product type (group 5) |
| `scheme_id` | int | Scheme |
| `account_id` | int | Exact account id |
| `branch_id` | int | Branch |
| `fo_id` | int | Field officer |
| `cust_type_cd` | int | `1` Group / `2` Individual |
| `member_id` | int | Individual accounts where the member is the primary **or** a joint holder |
| `group_id` | int | Accounts of this group |
| `op_mode_cd` | int | Operation mode |
| `status_cd` (alias `status`) | int | Group 14 code |
| `is_closed` | bool | `1` closed only, `0` open only |
| `from_date` / `to_date` | date | `appl_date` range |
| `keyword` (alias `search`) | string | Appl no, full account no, holder / member / group name or ref code, mobile, SB account no (exact), ref account no |
| `exact_account_no` | string | Exact trimmed case-insensitive match on `full_account_no` or `appl_no` (leading zeros preserved) |
| `match_mode` | string | `exact`, `substring`, or `contains`; when `exact` is sent without `exact_account_no`, `keyword` matches exact account/application number |

Results are sorted by `appl_date`, newest first.

```bash
curl -X GET "http://116.193.129.229:8080/api/DepositAccountList?deposit_type_cd=1&prod_type_cd=2&is_closed=0&page=1&per_page=20" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json"
```

### Success `200`: savings account object

```json
{
  "success": true,
  "message": "Deposit accounts retrieved successfully",
  "data": [
    {
      "account_id": 19,
      "appl_no": "DA-2026-00004",
      "appl_date": "30/10/2026",
      "deposit_type_cd": 1,
      "deposit_type_desc": "Savings",
      "scheme_id": 2,
      "scheme_code": "DS-0004",
      "scheme_name": "test 2",
      "scheme_roi_percent": 12,
      "special_catg_cd": 1,
      "special_catg_desc": "Normal",
      "cust_type_cd": 1,
      "cust_type_desc": "Group",
      "cust_id_primary": 4,
      "primary_ref_code": "GRP-0004",
      "primary_name": "Sakhi SHG",
      "primary_mobile": null,
      "cust_id_joint1": null,
      "joint1_ref_code": null,
      "joint1_name": null,
      "cust_id_joint2": null,
      "joint2_ref_code": null,
      "joint2_name": null,
      "holder_name": "Sakhi SHG",
      "op_mode_cd": 5,
      "op_mode_desc": "Authorised Signatory",
      "nom_regd": false,
      "nominee_count": 0,
      "signatory_count": 2,
      "account_no": null,
      "full_account_no": "BR0002/DS-0004/00001",
      "member_count": 2,
      "ref_ac_no": null,
      "start_date": "30/10/2026",
      "current_balance": 1000,
      "prod_type_cd": 2,
      "prod_type_desc": "Group",
      "sb": {
        "sb_id": 9,
        "start_date": "30/10/2026",
        "account_no": null,
        "ref_ac_no": null,
        "cbs_ac_no": null,
        "roi": 12,
        "opening_deposit": 1000,
        "current_balance": 1000,
        "available_balance": 1000,
        "created_on": "30/10/2026 15:50:12"
      },
      "td": null,
      "closing_date": null,
      "closing_reason": null,
      "is_closed": false,
      "fo_id": null,
      "fo_code": null,
      "fo_name": null,
      "branch_id": 2,
      "branch_code": "BR0002",
      "branch_name": "Salt Lake Branch",
      "status_cd": 1,
      "status_desc": "Active",
      "is_active": true,
      "created_by": 1,
      "created_by_name": "admin",
      "created_at": "30/10/2026 15:50:12"
    }
  ],
  "meta": { "total": 1, "page": 1, "per_page": 20, "last_page": 1, "has_more": false }
}
```

| Field | Notes |
|-------|-------|
| `primary_*` | From `mst_group` (group) or `mst_member` (individual). `primary_mobile` is `null` for groups. |
| `account_no` | Legacy field. Savings returns `null`; display `full_account_no` |
| `full_account_no` | Code Series number for new savings accounts, or the existing number for older accounts; `null` until the SB row exists. |
| `member_count` | Rows in `mst_deposit_account_sb_bulk` (group savings) |
| `current_balance` | SB current balance |
| `sb` | SB detail row (`null` only for accounts created before SB rows were mandatory) |
| `td` | Always `null` for savings |
| `prod_type_cd` / `prod_type_desc` | Scheme product type (group 5) |

---

## 3. DepositAccountView

Everything the SB account details page needs, in one call.

```
GET /api/DepositAccountView?account_id=19&txn_limit=10
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `account_id` | int | Yes | Account |
| `txn_limit` | int | No | Latest transactions to return (default 10, max 200) |

### Success `200`

The [savings account object](#success-200-savings-account-object) plus `holder_images`, `members`, `nominees`, `signatories`, `transactions` and `transaction_count`:

```json
{
  "success": true,
  "message": "Deposit account retrieved successfully",
  "data": {
    "account_id": 17,
    "full_account_no": "HO0001/DS-0004/00001",
    "...": "all savings account fields",
    "holder_images": [
      {
        "holder_role": "PRIMARY", "cust_type_cd": 2, "cust_id": 9043, "ref_code": "CDASDFAS", "name": "DA",
        "photo_path": "member/9043/photo 1.jpg",
        "photo_url": "http://116.193.129.229:8080/storage/member/9043/photo%201.jpg",
        "signature_path": "https://cdn.example.com/s.png",
        "signature_url": "https://cdn.example.com/s.png"
      }
    ],
    "members": [
      {
        "id": 1, "account_id": 19, "member_id": 9041, "member_ref_code": "CUST-2026-0001", "member_name": "ZDC",
        "mobile_no": "9876500001", "group_id": 4, "group_name": "Sakhi SHG", "member_role": "Secretary",
        "is_current_member": true, "open_date": "30/10/2026", "current_balance": 0,
        "ac_status_cd": 1, "ac_status_desc": "Active", "created_by": 1, "created_on": "30/10/2026 15:50:12",
        "photo_path": "member/9041/photo.jpg",
        "photo_url": "http://116.193.129.229:8080/storage/member/9041/photo.jpg",
        "signature_path": null, "signature_url": null
      }
    ],
    "nominees": [ "… DepositNomineeList item …" ],
    "signatories": [
      {
        "signatory_id": 5, "cust_id": 9043, "cust_name": "DA", "signatory_role": "…",
        "sign_file_nm": "WhatsApp Image 17/01/2026 at 8.07.28 PM copy.jpeg",
        "sign_url": "http://116.193.129.229:8080/storage/WhatsApp%20Image%202026-01-17%20at%208.07.28%20PM%20copy.jpeg",
        "photo_file_nm": "WhatsApp Image 17/01/2026 at 8.07.28 PM.jpeg",
        "photo_url": "http://116.193.129.229:8080/storage/WhatsApp%20Image%202026-01-17%20at%208.07.28%20PM.jpeg",
        "member_signature_path": "https://cdn.example.com/s.png",
        "member_signature_url": "https://cdn.example.com/s.png",
        "member_photo_path": "member/9043/photo 1.jpg",
        "member_photo_url": "http://116.193.129.229:8080/storage/member/9043/photo%201.jpg",
        "...": "DepositSignatoryList item"
      }
    ],
    "transactions": [
      {
        "trans_id": 17, "trans_no": "ST-0000004", "trans_date": "30/10/2026", "effect_date": "30/10/2026",
        "trans_mode": "CA", "trans_mode_desc": "Cash", "trans_type_cd": 1, "trans_type_desc": "Deposit",
        "trans_amount": 1000, "balance_after": 1000, "ledger_narration": "Opening deposit",
        "voucher_id": 77, "status_cd": 2, "status_desc": "Approved", "...": "SavingsTransactionList item"
      }
    ],
    "transaction_count": 1
  }
}
```

- `members` is empty for individual accounts.
- `transactions` holds the newest `txn_limit` rows; `transaction_count` is the total.

#### Images

Every image comes as the stored value (`*_path` / `*_file_nm`) plus a ready-to-use link (`*_url`). Use the `*_url` directly in `<img src>`; it is `null` when no image was uploaded (show a placeholder / initials avatar).

| Where | Fields | Source |
|-------|--------|--------|
| `holder_images[]` | `photo_url`, `signature_url` | `mst_member.Photo_Path` / `Signature_Path` of the primary holder (`holder_role` `PRIMARY`) and joint holders (`JOINT1`, `JOINT2`). A group primary holder has no own images (`null`); use `members[]`. |
| `members[]` (group accounts) | `photo_url`, `signature_url` | `mst_member.Photo_Path` / `Signature_Path` of each group member |
| `signatories[]` | `sign_url`, `photo_url` | Signatory's own files (`mst_deposit_account_signatory.Sign_FileNm` / `Photo_FileNm`) |
| `signatories[]` | `member_signature_url`, `member_photo_url` | The signatory member's photo / signature from `mst_member` (fallback when the signatory files are empty) |

Link rules: a stored absolute URL (`http://`, `https://`) is returned unchanged; a relative path or file name is joined to the media base URL (`MEDIA_BASE_URL` in `.env`, default `{APP_URL}/storage`) with spaces and special characters URL-encoded. Set `MEDIA_BASE_URL` to wherever the frontend upload service stores the files.

**UI:** show the primary holder's photo and signature in the account header, joint holders beside it, a photo column in the group members table, and signature + photo thumbnails on each signatory card (prefer `sign_url` / `photo_url`, fall back to `member_signature_url` / `member_photo_url`). Open a full-size preview on click.

`404` *Deposit account not found*.

---

## 4. DepositAccountAdd

```
POST /api/DepositAccountAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `appl_date` | date | Yes | Not in the future |
| `scheme_id` | int | Yes | Active savings scheme of the chosen product type |
| `cust_type_cd` | int | Yes | `1` Group, `2` Individual (must suit the product type) |
| `cust_id_primary` | int | Yes | Group id or member id |
| `op_mode_cd` | int | Yes | Group 9 |
| `prod_type_cd` | int | No (recommended) | Group 5; checked against the scheme |
| `deposit_type_cd` | int | No | `1`; defaults to the scheme's type |
| `appl_no` | string | No | Max 25; generated when blank |
| `special_catg_cd` | int | No | Group 11 |
| `cust_id_joint1` / `cust_id_joint2` | int | No | Member ids (individual only) |
| `holder_name` | string | No | Max 300; built when blank |
| `nom_regd` | bool | No | Default `false`; not for groups |
| `fo_id` | int | No | Defaults to the customer's FO |
| `branch_id` | int | No | Defaults to (and must equal) the customer's branch |
| `status_cd` | int | No | Legacy input accepts `1` or `7`. Finance approval determines the actual initial status. |
| `sb` | object | No | SB details, below |
| `signatories` | array | Required when `op_mode_cd` is 1 | Exactly one member for single mode; otherwise optional (1–10). Each item requires `cust_id`; `sign_file_nm` and `photo_file_nm` are optional file names, max 75 characters. |

`sb` block:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `start_date` | date | No | Default `appl_date`; not before it, not in the future |
| `ref_ac_no` | string | No | Max 15, unique |
| `cbs_ac_no` | string | No | Max 25, unique |
| `roi` | decimal | No | 0 – 100; default = scheme rate |
| `opening_deposit` | decimal | Conditional | Must be at least the selected scheme’s `min_balance`; omitted means 0. A positive value creates the opening transaction, subject to the existing approval rules. |
| `payment_mode_cd` | int | No | Group 41, `1` Cash (default) or `3` Bank Transfer |
| `utr_no` | string | For mode `3` | Bank transfer reference, up to 25 letters, digits, hyphens, or slashes, beginning with a letter or digit |
| `remarks` | string | No | Max 250; stored on the opening deposit transaction |

**Individual savings account with a cash opening deposit:**

```json
{
  "appl_date": "30/10/2026",
  "prod_type_cd": 1,
  "scheme_id": 5,
  "cust_type_cd": 2,
  "cust_id_primary": 9041,
  "op_mode_cd": 1,
  "special_catg_cd": 1,
  "signatories": [{ "cust_id": 9041 }],
  "nominees": [{ "nom_name": "Mita Saha", "relation_cd": 5, "age": 30, "share_percent": 100 }],
  "sb": { "opening_deposit": 1000, "payment_mode_cd": 1, "remarks": "Opening cash" }
}
```

**Joint account (Either Or Survivor):**

```json
{
  "appl_date": "30/10/2026",
  "prod_type_cd": 1,
  "scheme_id": 5,
  "cust_type_cd": 2,
  "cust_id_primary": 9041,
  "cust_id_joint1": 9042,
  "op_mode_cd": 3,
  "nom_regd": true,
  "sb": { "opening_deposit": 500 }
}
```

**Group savings account (cheque):**

```json
{
  "appl_date": "30/10/2026",
  "prod_type_cd": 2,
  "scheme_id": 2,
  "cust_type_cd": 1,
  "cust_id_primary": 4,
  "op_mode_cd": 5,
  "sb": { "opening_deposit": 1000, "payment_mode_cd": 3, "utr_no": "NEFT1234567890", "ref_ac_no": "SHG-0004" }
}
```

```bash
curl -X POST "http://116.193.129.229:8080/api/DepositAccountAdd" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json" -H "Content-Type: application/json" \
  -d '{"appl_date":"30/10/2026","prod_type_cd":1,"scheme_id":5,"cust_type_cd":2,"cust_id_primary":9041,"op_mode_cd":1,"signatories":[{"cust_id":9041}],"sb":{"opening_deposit":1000}}'
```

**Validation and transaction:** For a scheme minimum of `100.00`, an opening deposit below `100.00`, including an omitted value, returns `422`. A single-operation account requires exactly one active, eligible signatory at creation. An individual signatory must be an account holder; a group signatory must be an active member of that group. The account, optional nominees, signatory and opening transaction are saved together; validation failure rolls them back. The optional `nominees` array uses the rules in [DepositNominee.md](DepositNominee.md); it is only valid for individual accounts. Historical opening-balance imports remain unaffected. Existing below-minimum accounts can be edited without changing their opening deposit; an opening deposit changed before any transaction must meet the minimum. Single-operation accounts cannot add or reactivate a second active signatory.

### Success `201`

```json
{
  "success": true,
  "message": "Deposit account created successfully. Opening deposit: Deposit of 1,000.00 posted successfully",
  "data": {
    "account_id": 20,
    "appl_no": "DA-2026-00005",
    "full_account_no": "BR0002/DS-0004/00002",
    "current_balance": 1000,
    "...": "savings account object",
    "opening_transaction": {
      "trans_id": 17,
      "trans_no": "ST-0000004",
      "trans_amount": 1000,
      "status_cd": 2,
      "status_desc": "Approved",
      "balance_after": 1000,
      "voucher_id": 77,
      "voucher_no": "RCP-00006",
      "voucher_note": null,
      "message": "Deposit of 1,000.00 posted successfully"
    }
  }
}
```

- `opening_transaction` is `null` when there is no opening deposit.
- For a new account pending approval, use Deposit Approval to approve the account and opening payment together. The payment affects the balance when that approval posts.
- If the account is already active and only its payment is pending, approve the payment in Deposit Approval. A pending payment has `status_cd: 1` (Entered, option group 48), `balance_after: null`, and `voucher_id: null`.

---

## 5. DepositAccountEdit

```
POST /api/DepositAccountEdit
```

Send `account_id` (required) plus any Add field except `status_cd`:

- Fields left out keep their current value. Send `null` to clear an optional field.
- In the `sb` block, only the fields you send change. Sending `sb` for an account without an SB row creates it.
- When an individual account changes from joint to single (`op_mode_cd: 1`), the API clears joint holders, keeps the primary holder as the sole active signatory, and deactivates other signatories. If the primary holder is not yet an active signatory, the API adds them, subject to normal eligibility checks. These changes are audited and occur in the same transaction.
- For a group account with multiple active signatories, send `single_signatory_id` with the **signatory record ID** to retain. With one active signatory it is retained automatically; with none, or an invalid selection, the API returns `422`. Retrieve IDs from `DepositAccountView` or `DepositSignatoryList`. Refresh account and signatory details after saving.

```json
{ "account_id": 19, "cust_id_joint1": null, "op_mode_cd": 1 }
```

```json
{ "account_id": 10, "sb": { "opening_deposit": 1000, "payment_mode_cd": 1 } }
```

The second example creates the SB row of an older account and posts its opening deposit (only when the account has no transactions).

### Success `200`

Same shape as Add, including `opening_transaction`, plus `holder_images` (photo / signature links of the primary and joint holders after the edit, same format as [DepositAccountView](#images)). Refresh the header images from it when the holders change. A closed account returns `422` *Closed deposit account cannot be edited*.

---

## 6. DepositAccountStatus (Activate / Deactivate)

```
POST /api/DepositAccountStatus
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `account_id` | int | Yes | Account |
| `status_cd` | int | Yes | Group 14: `1` Activate, `2` Deactivate (Inoperative), `3`–`7` others |

```json
{ "account_id": 19, "status_cd": 2 }
```

### Success `200`

- Returns the savings account object with the message *Deposit account status changed to Inoperative*.
- Sending the current status again returns `200` *Deposit account is already inoperative*.
- Group member rows (`members[].ac_status_cd`) follow the new status.
- If a pending account has an opening payment, use Deposit Approval. Activating it through this status endpoint returns `422`.
- A closed account returns `422`; activation with an inactive branch returns `422`.

---

## 7. DepositAccountClose

### Preview closure interest

`GET /api/SavingsClosureQuote?account_id=19&closing_date=15%2F12%2F2026` returns a read-only preview for Basundhara. `closing_date` uses `dd/mm/yyyy`, is optional and defaults to the server date. The standard `data` object includes `account_id`, `closing_date`, `current_balance`, `interest_allowed`, `rate`, `last_interest_date`, `interest_from_date`, `interest_days`, `balance_days` and `calculated_interest`. Decimal values are returned as strings. The calculation uses posted day-end balances and the savings account's own recorded rate, including an explicit zero rate; it excludes previously recorded interest periods, includes the closing date, and rounds to two decimal places. Setting 16 disables the calculation when set to 0. The routine uses the effective date of the latest posted type-3 transaction and the latest recorded interest period, whichever is later.

Use the quote to populate the interest and balance on the form. Run the quote for today's date before submitting a closure.

### Submit S/B closure

```http
POST /api/SavingsClosureSubmit
```

```json
{"account_id":19,"closing_reason":"Customer request","pay_mode_cd":4,"sb_account_id":23,"interest_amount":"70.00"}
```

| Field | Rule |
| --- | --- |
| `account_id` | Required. An open, approved and active savings account. |
| `closing_reason` | Required, up to 150 characters. |
| `closing_date` | Optional, in `dd/mm/yyyy`. Defaults to today. Submission requires today's tenant date. |
| `interest_amount` | Optional decimal with up to two places. Omit to use calculated interest, or send `"0.00"` to waive it. With setting 16 set to No, only zero is allowed. |
| `pay_mode_cd` | Cash (`1`) or S/B transfer (`4`) for a positive payout. Omit for a zero payout. |
| `sb_account_id` | Required for transfer. Use another open, approved, active savings account of the same primary holder or group and branch. Omit for cash. |

HTTP 201 returns `closure_request_id`, `account_id`, `status_cd`, `principal_amount`, `calculated_interest`, `interest_amount` and `payout_amount`. Status `2` means the withdrawal approval threshold requires a checker. The source principal stays reserved in the available balance, including after a balance repair. Status `5` means the account is closed. A completed result also includes `close_id`, `voucher_id`, `voucher_no`, `interest_trans_id`, `withdrawal_trans_id` and `destination_trans_id` where applicable.

An active loan or active term deposit of the primary individual holder or group blocks submission and approval. In individual cases, the check also covers loans or term deposits held jointly by the source account's primary holder. Pending savings transactions or an existing hold block submission. If the source balance, calculated interest or relevant account conditions change, reject the request and submit it again.

### Approve or reject

Load `GET /api/ApprovalDepositList?item_type=savings_closure`. Each pending row uses the closure request ID as `record_id` and includes a `closure` object with source and destination accounts, closure date and reason, principal, calculated interest and requested interest. To decide, use `POST /api/ApprovalDepositAction` with `{"item_type":"savings_closure","record_id":15,"approve":true}`. For rejection, use `approve:false` and include `remarks`. Rejection returns status `4` and releases the hold. See [Finance Approval](FinanceApproval.md).

Posting uses today's posting date and the requested closure date as the effective date. For a balance of ₹600 and interest of ₹70, one voucher debits the source savings liability ₹600, debits savings interest expense ₹70 and credits either cash or the destination savings liability ₹670. It links the type 3 interest credit (when positive), type 2 withdrawal and the type 1 credit for an S/B transfer. A zero payout closes without a voucher or savings transaction. Posting and closing form one tenant transaction, so a failure leaves a previously pending request and hold intact.

The [closure request migration](../database/migrations/2026_12_15_sb_closure_requests.sql), matching Basundhara routines, shared financial capability check and Laravel release are required. The legacy `POST /api/DepositAccountClose` remains the generic zero-balance endpoint for other deposit types.

---

## 8. DepositAccountMemberList

```
GET /api/DepositAccountMemberList?account_id=19
```

Returns the same `members` array as View (empty for individual accounts).

---

## 9. DepositAccountMemberSync

Adds members who joined the group after the account was opened and re-syncs member statuses.

```
POST /api/DepositAccountMemberSync
```

```json
{ "account_id": 19 }
```

### Success `200`

Returns the `members` array with the message *2 member(s) added to the account* or *Account synced*.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Missing / invalid token |
| `404` | Account, scheme, group, member, branch or field officer not found |
| `422` | Validation and business rules: product type vs scheme or customer type; inactive scheme / customer; joint holders vs operation mode; duplicate open savings account; duplicate appl / account / ref / CBS no; branch; closed account; status; close rules; edit locks; `td` sent for a savings account; opening deposit rules (financial year, branch day, backdating) |
| `500` | Unexpected server error |

---

## Frontend UI/UX Guide

| Item | Value |
|------|-------|
| Menu | Deposits → **Savings Accounts** |
| Routes | `/deposits/savings`, `/deposits/savings/new`, `/deposits/savings/{account_id}`, `/deposits/savings/{account_id}/edit` |
| Lookups | `DepositProductSchemeList?deposit_type_cd=1`, `MemberList?status_cd=1`, `GroupList?status_cd=1`, `StaffList?branch_id=…&status=1`, `ApplOptionsList?opt_grp_id=` 9, 11, 14, 41 |

### List page

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│ Savings Accounts                                          [ + Open account ]     │
├──────────────────────────────────────────────────────────────────────────────────┤
│ 🔍 A/c no, appl no, name, mobile   Product ▾  Scheme ▾  Branch ▾  Customer ▾     │
│ Status ▾   Open/Closed ▾ (Open)   Appl date [from]–[to]               [ Reset ]  │
├──────────────────────────────────────────────────────────────────────────────────┤
│ A/c no / Appl       │ Holder(s)              │ Product · Scheme │ Balance │ Status│⋮│
│ BR0002/DS-0004/00001│ Sakhi SHG (Group · 2)  │ Group · test 2   │ ₹1,000  │ ●Active│⋮│
│ DA-2026-00004       │ GRP-0004               │ 12%              │         │       │ │
└──────────────────────────────────────────────────────────────────────────────────┘
```

- Every list call sends `deposit_type_cd=1`; the default filter is `is_closed=0`.
- The **Product** filter uses the product types from `DepositProductSchemeList`. Picking one narrows the **Scheme** filter to that product's `schemes` and sends `prod_type_cd`.
- Column 1: `full_account_no` (or *Not opened* when `null`), with `appl_no` below it.
- Holder column: `holder_name`, with `primary_ref_code`, `cust_type_desc` and, for groups, `member_count` below it.
- Status chip (`status_cd`): 1 green, 7 amber, 2/3 grey, 4 red, 5/6 orange. Closed accounts get a grey **Closed** chip and a muted row.
- Row menu ⋮: **View**, **Edit**, **Activate / Deactivate**, **Change status**, **Close**. When `is_closed`, show only View.

### Open account (stepper)

1. **Product & scheme**
   - Product type radio cards from `DepositProductSchemeList` (Individual / Group / Current).
   - Then a scheme select showing **only** that product's `schemes`, with code, name, rate and minimum balance.
   - Product types without schemes are disabled (*No active scheme*).
2. **Customer**
   - Individual product: member search. Group product: group search. Current product: an Individual / Group toggle first.
   - Show a customer card (branch, FO, joining / formation date) and pre-fill `branch_id` and `fo_id`.
3. **Holders & operation**
   - Operation mode; for groups offer only Single / Authorised Signatory.
   - Joint holder pickers appear when the mode needs them. Show a live holder-name preview, the special category, and the nominee toggle (individual only).
4. **Savings details**
   - Start date (default = application date), Rate % (default = scheme rate), Account no (placeholder *Auto*), Ref no, CBS no.
   - **Opening deposit** amount, **Payment mode** (Cash or Bank Transfer), UTR for Bank Transfer, and remarks.
   - Hint under the amount: *Minimum balance ₹{min_balance}*.
5. **Application**
   - Date (max today), Application no (placeholder *Auto*), Field officer, initial status Active / KYC Pending.

Submit → `DepositAccountAdd`. On `201`:
- Toast *Account {full_account_no} opened*.
- If `opening_transaction.status_cd = 1`, show an info banner *Opening deposit sent for approval*.
- Show the receipt voucher number once posted. The response includes `opening_transaction.payment_mode_cd` and `opening_transaction.utr_no` for review.
- Then open the View page.

### View page (SB account details)

- Header: holder name, `full_account_no`, status chip, **Balance** (`sb.current_balance`), **Available** (`sb.available_balance`), and a Closed badge when closed.
- Actions: **Deposit / Withdraw** (opens the SavingsTransaction form for this account), **Edit**, **Activate / Deactivate**, **Close**.
- Tabs:
  - **Overview**: product, scheme, rate, mode, holders, branch, FO, created by / at.
  - **Members** (group accounts): `members` table with role, open date and status, plus a **Sync members** button → `DepositAccountMemberSync`.
  - **Nominees** / **Signatories**: lists with links to their screens.
  - **Transactions**: `transactions` with voucher no; *View all* → SavingsTransaction screen filtered by `account_id`.
- Show a banner when `nom_regd = true` and `nominees` is empty.

### Edit

- The same form, pre-filled. Send `account_id` plus only the changed fields.
- Once `full_account_no` exists or `transaction_count > 0`, lock Product, Scheme, Customer type and Primary customer (*Locked after the account is opened*).
- Lock Start date, Account no and Opening deposit when `current_balance ≠ 0` or there are transactions.

### Activate / Deactivate / Status / Close

- **Activate** (`status_cd 1`) and **Deactivate** (`status_cd 2`) are quick actions with a confirm dialog. **Change status** opens a popover with all group 14 options and a short help text for each.
- **Close** dialog:
  - Shows the balance and is disabled when the balance is not zero (*Withdraw / transfer the balance first*).
  - Fields: Closing date (min `appl_date`, max today) and Reason (required).

### Error mapping

| Message contains | Show at |
|------------------|---------|
| `product type` / `savings product` | Product / Customer type |
| `scheme` / `Deposit type` / `open account in this savings scheme` | Scheme |
| `member` / `group` / `primary` | Customer |
| `Joint holder` / `operation` | Holders / mode |
| `Senior citizen` / `special category` | Special category |
| `Branch` / `field officer` | Branch / FO |
| `Application number` / `Application date` | Application step |
| `Account number` / `Reference` / `CBS` / `SB start date` / `rate` | Savings details |
| `Opening deposit:` | Opening deposit field (toast for branch-day / financial-year messages) |
| `cannot be changed once` / `Closed deposit account` | Toast + reload |
| `balance must be zero` / `Freezed` / `Closing` | Close dialog |

### Polish

- Money right-aligned, ₹, 2 decimals. Dates shown as `DD/MM/YYYY`, sent as `DD/MM/YYYY`.
- Branch-bound users get a fixed `branch_id` filter.
- Always show status as text, not colour only.

---

## Sources

- Procedures:
  - `database/procedures/priomicro_basundhara_deposit_account.sql` (`USP_DEPOSIT_ACCOUNT_LIST`, `USP_DEPOSIT_ACCOUNT_ADD_EDIT`, `USP_DEPOSIT_ACCOUNT_STATUS`, `USP_DEPOSIT_ACCOUNT_CLOSE`)
  - `database/procedures/priomicro_basundhara_deposit_account_sb_td.sql` (`USP_DEPOSIT_ACCOUNT_SB_SAVE`)
  - `database/procedures/priomicro_basundhara_deposit_account_savings.sql` (`USP_DEPOSIT_PRODUCT_SCHEME_LIST`, `USP_DEPOSIT_ACCOUNT_PRODUCT_CHECK`, `USP_DEPOSIT_ACCOUNT_SB_SYNC`, `USP_DEPOSIT_ACCOUNT_MEMBER_LIST`, `USP_SAVINGS_VOUCHER_POST`, `USP_SAVINGS_TRANSACTION_VOUCHER`)
  - `database/procedures/priomicro_basundhara_savings_transaction.sql`
- Services: `app/Services/DepositAccountService.php`, `app/Services/SavingsTransactionService.php`
- Controllers: `app/Http/Controllers/Api/DepositAccountController.php`, `app/Http/Controllers/Api/SavingsTransactionController.php`

`USP_DEPOSIT_ACCOUNT_SB_SYNC` applies `utf8mb4_unicode_ci` to branch and scheme code fallbacks so account creation works when the routine was created under a different connection collation. Its arguments and result contract are unchanged.

Savings stores its formatted number in `mst_deposit_account_sb.Full_Account_No`. The former numeric account number is ignored on write and returned as `null` for savings in legacy response fields. The header number is null. The header stores application status (group 48) and the detail stores operational status (group 14). The list still returns the operational status in `status_cd` and the formatted number in `full_account_no`.
