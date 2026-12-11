# Frontend optimized API contracts (Phase 04A)

Source inspection: 2026-12-10. This describes the checked-in implementation, not a claim that any particular tenant has deployed it. All examples below are illustrative synthetic fixtures, not observed customer data. See the capability JSON for evidence and unknowns. Source references are repository-relative identifiers; this document contains the integration material needed without the repository.

## Common HTTP contract

All list routes below use GET, `Authorization: Bearer <token>` and `Accept: application/json`; authentication chooses the tenant from the authenticated organization's schema. The caller must have the applicable read/menu permission. BranchList has the special shared lookup rule described below. Never supply a tenant or actor. For branch-scoped customer, account, KYC and opening-balance calls, branch users are restricted to their authenticated branch and explicit other-branch requests return 403; head/admin can filter where supported. Master accounting lists are tenant-wide. Virtual bank has its own branch mapping rules below.

List success is `{ "success": true, "message": "...", "data": [], "meta": { "total": 0, "page": 1, "per_page": 50, "last_page": 1, "has_more": false } }`. The message is endpoint-specific. These metadata values are integers except `has_more` boolean. Empty results have `data: []`, `total: 0`, `last_page: 1`; extra counts or totals are described below. Ordinary pagination defaults to page 1 and 50 per page, maximum 200. Some controllers clamp invalid numeric values; others validate and return 422. Never rely on clamping. `OpeningDepositCustomerList` accepts a positive per_page then caps it; workspace and VirtualBank validate max 200. Optional filters default to no filter unless stated. Query strings and IDs must be sent as strings in URLs; exact identifiers must never be coerced to numbers.

Expected error envelope where `ApiResponse` handles the error: `{"success":false,"message":"Forbidden. You can only access your own branch.","errors":null,"data":null}` (403). Validation uses Laravel's JSON validation response, normally `{"message":"The given data was invalid.","errors":{"match_mode":["The selected match mode is invalid."]}}` (422; wording can vary). Authentication and menu middleware may have their own envelope. A generic list failure example for virtual banks is `{"success":false,"message":"Unable to retrieve records","errors":null,"data":null}` (500). Do not treat errors as zero results. No universal 503 capability contract exists; see compatibility below.

## Exact lookup

`exact_code` on member/group and opening customer or `exact_account_no` on savings/deposit account is a trimmed string up to 150 characters; match is case-insensitive and preserves leading zeroes. Member and group compare code OR reference code; account searches compare full account number OR application number. These comparisons are OR within the exact predicate, while other supplied filters, scope and any separately supplied keyword remain additional constraints. When `match_mode=exact` and the explicit exact parameter is absent, `keyword` becomes the exact code/number predicate. Accepted modes are `exact`, `substring`, `contains`; the latter two select normal search. Omitted mode is normal search unless an explicit exact parameter is present. Blank exact values are ignored. Results are lists, not uniqueness guarantees: show all matches, paginate, and do not automatically choose the first.

Illustrative requests: `MemberList?exact_code=MEM-001`; `MemberList?exact_code=0042`; `GroupList?keyword=0042&match_mode=exact`; `DepositAccountList?exact_account_no=SA-0001`; `SavingsCustomerList?exact_account_no=00042`. A reference code matching another record's member code can return multiple records; an absent value returns the empty envelope. An explicit other-branch request by a branch user returns 403; without that request other branches are excluded. Do not infer an exact match from a failed request.

## Per-endpoint contracts

The following query tables are reproduced from the module contracts; all are optional except where indicated. Examples in this section are synthetic, sanitized shape examples. Where a field or format depends on data, treat the sample as illustrative and preserve nullability. `page`/`per_page`, authentication, errors and scope follow the common contract unless overridden.

### MemberList

GET `/api/MemberList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination (default 50, max 200) |
| `member_id` | int | No | Exact member; response remains a paginated `data` array. |
| `branch_id` | int | No | Filter by branch |
| `center_id` | int | No | Filter by center |
| `group_id` | int | No | Members currently active in this group; returned group fields describe this group. |
| `fo_id` | int | No | Filter by field officer |
| `gender_cd` | int | No | Options group 28 |
| `status_cd` / `status` | int | No | 1 Active, 2 Inactive, 3 Suspended, 4 Closed, 5 Death |
| `keyword` / `search` | string | No | Name, member code, ref code, mobile, father / spouse name (partial), exact PAN |
| `exact_code` | string | No | Exact trimmed case-insensitive match on `member_code` or `ref_code` (leading zeros preserved) |
| `match_mode` | string | No | `exact`, `substring`, or `contains`; when `exact` is used without `exact_code`, `keyword` matches exact `member_code`/`ref_code` |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Members retrieved successfully",
  "data": [
    {
      "member_id": 1,
      "member_code": "fixture",
      "ref_code": "fixture",
      "member_name": "fixture",
      "father_name": "fixture",
      "mother_name": null,
      "spouse_name": "fixture",
      "gender_cd": 2,
      "gender_desc": "fixture",
      "date_of_birth": null,
      "age": 36,
      "marital_status_cd": 2,
      "marital_status_desc": "fixture",
      "religion_cd": 1,
      "religion_desc": "fixture",
      "caste_cd": 1,
      "caste_desc": "fixture",
      "mobile_no": "fixture",
      "alternate_mobile_no": null,
      "email_id": "fixture",
      "pan_no": "fixture",
      "branch_id": 2,
      "branch_code": "fixture",
      "branch_name": "fixture",
      "center_id": 1,
      "center_name": "fixture",
      "group_id": 1,
      "group_code": "fixture",
      "group_name": "fixture",
      "member_role": "fixture",
      "addresses": [
        {
          "member_loc_id": 9,
          "add_type_cd": 1,
          "add_type_desc": "fixture",
          "address_line1": "fixture",
          "address_line2": null,
          "village": "fixture",
          "gram_panchayat": null,
          "block_name": null,
          "district_name": "fixture",
          "state_cd": 19,
          "state_name": "fixture",
          "pin_code": "fixture",
          "latitude": null,
          "longitude": null,
          "geo_verified": false,
          "geo_verified_date": null,
          "photo_path": null,
          "full_address": "fixture"
        }
      ],
      "joining_date": null,
      "occupation_details": "fixture",
      "monthly_income": 12000,
      "monthly_expense": 8000,
      "bank_name": "fixture",
      "bank_branch": "fixture",
      "bank_account_no": "fixture",
      "ifsc_code": "fixture",
      "nominee_name": "fixture",
      "nominee_rel_cd": 6,
      "nominee_rel_desc": "fixture",
      "nominee_dob": "fixture",
      "nominee_mobile": "fixture",
      "photo_path": null,
      "signature_path": null,
      "fo_id": 2,
      "fo_code": "fixture",
      "fo_name": "fixture",
      "nominees": [
        {
          "member_nominee_id": 3,
          "nominee_name": "fixture",
          "nominee_rel_cd": 6,
          "relation_desc": "fixture",
          "nominee_dob": "fixture",
          "nominee_mobile": "fixture",
          "share_percent": 60
        },
        {
          "member_nominee_id": 4,
          "nominee_name": "fixture",
          "nominee_rel_cd": 8,
          "relation_desc": "fixture",
          "nominee_dob": null,
          "nominee_mobile": null,
          "share_percent": 40
        }
      ],
      "adm_fees": 100,
      "adm_fee_pay_mode_cd": 1,
      "adm_fee_voucher_id": 71,
      "adm_fee_voucher_no": "fixture",
      "remarks": null,
      "kyc_count": 2,
      "kyc_verified_count": 1,
      "kyc_pending_count": 1,
      "kyc_rejected_count": 0,
      "status_cd": 1,
      "status_desc": "fixture",
      "is_active": true,
      "created_by": 1,
      "created_at": null,
      "updated_by": null,
      "updated_at": null
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/Member.md`; route `routes/api.php`.

### GroupList

GET `/api/GroupList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination (default 50, max 200) |
| `group_id` | int | No | Exact group |
| `branch_id` | int | No | Filter by branch |
| `center_id` | int | No | Filter by center |
| `fo_id` | int | No | Filter by field officer |
| `group_type_cd` | int | No | 1 SHG / 2 JLG |
| `status_cd` / `status` | int | No | 1 Active, 2 Inactive, 3 Suspended, 4 Closed |
| `keyword` / `search` | string | No | Name, group code, ref code, registration no, village (partial match) |
| `exact_code` | string | No | Exact trimmed case-insensitive match on `group_code` or `ref_code` (leading zeros preserved) |
| `match_mode` | string | No | `exact`, `substring`, or `contains`; when `exact` is used without `exact_code`, `keyword` matches exact `group_code`/`ref_code` |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Groups retrieved successfully",
  "data": [
    {
      "group_id": 1,
      "group_code": "fixture",
      "ref_code": "fixture",
      "group_name": "fixture",
      "branch_id": 2,
      "branch_code": "fixture",
      "branch_name": "fixture",
      "center_id": 1,
      "center_name": "fixture",
      "formation_date": null,
      "registration_no": "fixture",
      "registration_date": null,
      "member_no": 10,
      "active_members": 3,
      "group_type_cd": 1,
      "group_type_desc": "fixture",
      "group_gender_cd": 2,
      "group_gender_desc": "fixture",
      "meeting_frequency_cd": 1,
      "meeting_frequency_desc": "fixture",
      "meeting_day_cd": 3,
      "meeting_day_desc": "fixture",
      "meeting_time": "fixture",
      "village_name": "fixture",
      "gp_name": "fixture",
      "block_name": "fixture",
      "district_name": "fixture",
      "state_cd": 28,
      "state_name": "fixture",
      "pin_code": "fixture",
      "president_member_id": 9001,
      "president_name": "fixture",
      "secretary_member_id": 9002,
      "secretary_name": "fixture",
      "treasurer_member_id": 9003,
      "treasurer_name": "fixture",
      "bank_name": "fixture",
      "bank_branch": "fixture",
      "bank_account_no": "fixture",
      "ifsc_code": "fixture",
      "savings_amount": 100,
      "internal_lending": true,
      "grade": "fixture",
      "grade_date": null,
      "fo_id": 2,
      "fo_code": "fixture",
      "fo_name": "fixture",
      "adm_fees": 50,
      "remarks": null,
      "status_cd": 1,
      "status_desc": "fixture",
      "is_active": true,
      "created_by": 1,
      "created_at": null,
      "updated_by": null,
      "updated_at": null
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/Group.md`; route `routes/api.php`.

### Customer and group picker

GET `/api/OpeningDepositCustomerList`

| Query parameter | Required | Description |
| --- | --- | --- |
| `cust_type_cd` | Yes | `1` for groups, `2` for individual members. Only active records are returned. |
| `keyword` | No | Search text, up to 150 characters. |
| `exact_code` | No | Exact trimmed case-insensitive match on `customer_code` (`member_code`/`group_code`) or `ref_code` (leading zeros preserved). |
| `match_mode` | No | `exact`, `substring`, or `contains`; when `exact` is sent without `exact_code`, `keyword` matches exact code/reference code. |
| `branch_id` | No | Positive branch ID up to 32767. Head-office filter. |
| `page` | No | Positive integer, default 1. |
| `per_page` | No | Positive integer, default 50, capped at 200. |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Opening deposit customers retrieved",
  "data": [
    {
      "cust_type_cd": 2,
      "customer_id": 9042,
      "customer_code": "fixture",
      "ref_code": "fixture",
      "customer_name": "fixture",
      "branch_id": 2,
      "branch_name": "fixture",
      "group_id": 12,
      "group_code": "fixture",
      "group_name": "fixture",
      "member_role": "fixture"
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/OpeningDeposit.md`; route `routes/api.php`.

### SavingsCustomerList

GET `/api/SavingsCustomerList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination by customer (default 50, max 200) |
| `cust_type_cd` | int | No | `1` Group, `2` Individual (option group 34) |
| `deposit_type_cd` | int | No | The endpoint always applies `1` (Savings); other values are ignored. |
| `branch_id` | int | No | Account branch (also filters the accounts shown; branch users are scoped to their own branch) |
| `keyword` (or `search`) | string | No | Customer id (exact), member / group name, ref code, mobile, full account no, appl no, holder name |
| `exact_account_no` | string | No | Exact trimmed case-insensitive match on `full_account_no` or `appl_no` (leading zeros preserved) |
| `match_mode` | string | No | `exact`, `substring`, or `contains`; when `exact` is sent without `exact_account_no`, `keyword` matches exact account/application number |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Customers retrieved successfully",
  "data": [
    {
      "cust_type_cd": 1,
      "cust_type_desc": "fixture",
      "cust_id": 4,
      "member_id": null,
      "group_id": 4,
      "group_name": "fixture",
      "group_code": "fixture",
      "ref_code": null,
      "name": "fixture",
      "mobile_no": null,
      "branch_id": 2,
      "accounts": [
        {
          "account_id": 19,
          "full_account_no": "fixture",
          "appl_no": "fixture",
          "holder_name": "fixture",
          "deposit_type_cd": 1,
          "deposit_type_desc": "fixture",
          "scheme_id": 2,
          "scheme_code": "fixture",
          "scheme_name": "fixture",
          "prod_type_cd": 2,
          "prod_type_desc": "fixture",
          "branch_id": 2,
          "branch_code": "fixture",
          "branch_name": "fixture",
          "status_cd": 1,
          "status_desc": "fixture",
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
  "meta": {
    "total": 2,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/SavingsTransaction.md`; route `routes/api.php`.

### DepositAccountList

GET `/api/DepositAccountList`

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


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Deposit accounts retrieved successfully",
  "data": [
    {
      "account_id": 19,
      "appl_no": "fixture",
      "appl_date": null,
      "deposit_type_cd": 1,
      "deposit_type_desc": "fixture",
      "scheme_id": 2,
      "scheme_code": "fixture",
      "scheme_name": "fixture",
      "scheme_roi_percent": 12,
      "special_catg_cd": 1,
      "special_catg_desc": "fixture",
      "cust_type_cd": 1,
      "cust_type_desc": "fixture",
      "cust_id_primary": 4,
      "primary_ref_code": "fixture",
      "primary_name": "fixture",
      "primary_mobile": null,
      "cust_id_joint1": null,
      "joint1_ref_code": null,
      "joint1_name": null,
      "cust_id_joint2": null,
      "joint2_ref_code": null,
      "joint2_name": null,
      "holder_name": "fixture",
      "op_mode_cd": 5,
      "op_mode_desc": "fixture",
      "nom_regd": false,
      "nominee_count": 0,
      "signatory_count": 2,
      "account_no": null,
      "full_account_no": "fixture",
      "member_count": 2,
      "ref_ac_no": null,
      "start_date": null,
      "current_balance": 1000,
      "prod_type_cd": 2,
      "prod_type_desc": "fixture",
      "sb": {
        "sb_id": 9,
        "start_date": null,
        "account_no": null,
        "ref_ac_no": null,
        "cbs_ac_no": null,
        "roi": 12,
        "opening_deposit": 1000,
        "current_balance": 1000,
        "available_balance": 1000,
        "created_on": "fixture"
      },
      "td": null,
      "closing_date": null,
      "closing_reason": null,
      "is_closed": false,
      "fo_id": null,
      "fo_code": null,
      "fo_name": null,
      "branch_id": 2,
      "branch_code": "fixture",
      "branch_name": "fixture",
      "status_cd": 1,
      "status_desc": "fixture",
      "is_active": true,
      "created_by": 1,
      "created_by_name": "fixture",
      "created_at": null
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 20,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/SavingsDepositAccount.md`; route `routes/api.php`.

### MemberKycList

GET `/api/MemberKycList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination (default 50, max 200) |
| `member_kyc_id` | int | No | Exact document |
| `member_id` | int | No | All documents of one member |
| `branch_id` | int | No | Members of this branch |
| `doc_type_cd` | int | No | 1–6 |
| `verify_status` | int | No | `0` Pending, `1` Verified, `2` Rejected |
| `is_active` / `status` | bool | No | `1` / `true` active, `0` / `false` inactive; omit for both |
| `keyword` / `search` | string | No | Member name, ref code, mobile, exact member code, document number (spaces / hyphens ignored) |
| `include_status_counts` | bool | No | When `1`/`true`, adds `meta.counts: { "pending": N, "verified": N, "rejected": N }` using active branch/doc/active/keyword filters (ignoring `verify_status`) |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Member KYC documents retrieved successfully",
  "data": [
    {
      "member_kyc_id": 1,
      "member_id": 1,
      "member_code": "fixture",
      "ref_code": "fixture",
      "member_name": "fixture",
      "mobile_no": "fixture",
      "member_status_cd": 1,
      "member_status_desc": "fixture",
      "branch_id": 2,
      "branch_code": "fixture",
      "branch_name": "fixture",
      "doc_type_cd": 1,
      "doc_type_desc": "fixture",
      "kyc_no": "fixture",
      "kyc_no_masked": "fixture",
      "issue_date": null,
      "expiry_date": null,
      "is_expired": false,
      "verify_status": 0,
      "verify_status_desc": "fixture",
      "verify_remarks": null,
      "verified_by": null,
      "verified_by_name": null,
      "verified_at": null,
      "photo_path": "fixture",
      "back_photo_path": "fixture",
      "is_active": true,
      "created_by": 1,
      "created_by_name": "fixture",
      "created_at": null,
      "updated_by": null,
      "updated_at": null
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/MemberKyc.md`; route `routes/api.php`.

### AcctLedgerList

GET `/api/AcctLedgerList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination |
| `ledger_id` | int | No | Exact id |
| `mainhd_id` | int | No | Filter by main head |
| `keyword` / `search` | string | No | Name or code |
| `ledger_type` | int/null | No | Exact GL Account Type code (`opt_code`, group 52); aliases above are supported |
| `categ_name` | string/null | No | Exact category name through the main head, trimmed and case-insensitive; max 100 chars; omitted/blank means no category filter |
| `categ_id` | int | No | Exact category ID filter (`mst_acct_head.Categ_Id`) before pagination |
| `all` | bool | No | `1`/`true` returns up to 5000 matching rows in a single response (`page=1`) |
| `fields` | string | No | `full` (default) or `summary` (compact option projection skipping subledger/option subqueries) |
| `is_active` / `status` | int | No | `1` / `0` |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Account ledgers retrieved successfully",
  "data": [
    {
      "ledger_id": 1,
      "ledger_code": "fixture",
      "ledger_name": "fixture",
      "ledger_type": 1,
      "ledger_type_desc": "fixture",
      "mainhd_id": 1,
      "mainhd_code": "fixture",
      "mainhd_name": "fixture",
      "categ_id": 1,
      "categ_code": "fixture",
      "categ_name": "fixture",
      "categy_type": "DR",
      "adjustable_eligible": false,
      "is_active": true,
      "created_by": 1,
      "created_at": null,
      "subledger_count": 0
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/AcctLedger.md`; route `routes/api.php`.

### AcctCategoryList

GET `/api/AcctCategoryList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` | int | No | Default `1` |
| `per_page` | int | No | Default `50`, max `200` |
| `categ_id` | int | No | Exact id |
| `keyword` / `search` / `categ_name` | string | No | Name or code |
| `categy_type` / `category_type` | string | No | Exact type (2 chars) |
| `all` | bool | No | `1`/`true` returns up to 5000 matching rows in a single response (`page=1`) |
| `fields` | string | No | `full` (default) or `summary` (omits `head_count` projection) |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Account categories retrieved successfully",
  "data": [
    {
      "categ_id": 1,
      "categ_code": "fixture",
      "categ_name": "fixture",
      "categy_type": "AS",
      "head_count": 2
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 20,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/AcctCategory.md`; route `routes/api.php`.

### AcctHeadList

GET `/api/AcctHeadList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` | int | No | Default `1` |
| `per_page` | int | No | Default `50`, max `200` |
| `mainhd_id` | int | No | Exact id |
| `categ_id` | int | No | Filter by category |
| `keyword` / `search` / `mainhd_name` | string | No | Name or code |
| `is_active` / `status` | int | No | `1` / `0` |
| `all` | bool | No | `1`/`true` returns up to 5000 matching rows in a single response (`page=1`) |
| `fields` | string | No | `full` (default) or `summary` |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Account main heads retrieved successfully",
  "data": [
    {
      "mainhd_id": 1,
      "mainhd_code": "fixture",
      "mainhd_name": "fixture",
      "categ_id": 1,
      "categ_code": "fixture",
      "categ_name": "fixture",
      "categy_type": "AS",
      "is_active": true
    }
  ],
  "meta": {
    "total": 1,
    "page": 1,
    "per_page": 50,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/AcctHead.md`; route `routes/api.php`.

### BranchList

GET `/api/BranchList`

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` | int | No | Default `1` |
| `per_page` | int | No | Default `50`, max `200` |
| `branch_id` | int | No | Exact branch id |
| `keyword` / `search` | string | No | Name / code / address |
| `is_head` | int | No | `1` / `0`; includes active and inactive branches unless an active-status filter is also supplied |
| `is_active` / `status` | int | No | `1` / `0`; independent of `is_head` |
| `all` | bool | No | `1`/`true` returns up to 5000 matching branches in a single response (`page=1`) |
| `fields` | string | No | `full` (default) or `summary` (compact selector projection without contact/header text fields) |


Illustrative response shape (synthetic values):

```json
{
  "success": true,
  "message": "Branches retrieved successfully",
  "data": [
    {
      "branch_id": 1,
      "org_id": 1,
      "branch_code": "fixture",
      "branch_name": "fixture",
      "branch_address": "fixture",
      "branch_mobile": "fixture",
      "branch_mail": "fixture",
      "header_text": "fixture",
      "is_head": true,
      "is_active": true
    }
  ],
  "meta": {
    "total": 2,
    "page": 1,
    "per_page": 10,
    "last_page": 1,
    "has_more": false
  }
}
```
Source: `api_docs/Branch.md`; route `routes/api.php`.

### VirtualBankList, VirtualBankConfigList, VirtualBankMappingList

Routes: GET `/api/VirtualBankList`, GET `/api/VirtualBankConfigList`, GET `/api/VirtualBankMappingList`. Bank list has `page`, `per_page`, `all`, `fields`; it returns active banks with `bank_id`, `bank_name`, `bank_short_name`. Config list additionally accepts optional integer `id` (1–32767) and `is_active` (0 or 1). Mapping additionally accepts `id`, `virtual_id`, `org_branch_id` (each 1–32767), `is_active` (0 or 1). Page is 1–2147483647 and per_page 1–200; `all` and `fields` follow master rules. Messages are respectively `Banks retrieved`, `Configurations retrieved`, `Mappings retrieved`. Full config and mapping rows follow the fields below; config hides key/IV/secret and QR path and exposes presence flags and `has_qr_image`. Branch users see configs actively mapped to their branch and only their branch mappings; organization scope comes from auth. Read permission for `/master/virtual-ac-config` is required. Master data may be tenant-specific.

Illustrative bank response: `{"success":true,"message":"Banks retrieved","data":[{"bank_id":1,"bank_name":"Example Bank","bank_short_name":"EX"}],"meta":{"total":1,"page":1,"per_page":50,"last_page":1,"has_more":false}}`. Empty responses use the common shape with respective message. Config full fields from the SELECT: `id`, `bank_id`, `bank_name`, `branch_code`, `ifsc_code`, `account_no`, `cif_no`, `tender_id`, `maker_id`, `checker_id`, `client_id`, `upi_id`, `config_name`, `purpose_cd`, `max_amount`, `is_active`, `created_by`, `created_at`, `has_hex_key`, `has_hex_iv_key`, `has_secret_id`, `has_qr_image`; consult actual returned objects for optional nullable values. Full mapping: `id`, `virtual_id`, `org_branch_id`, `branch_code`, `branch_name`, `is_active`, `created_by`, `created_at`, `bank_id`, `bank_name`, `config_name`. Source: `BankVirtualController`, `BankVirtualService`, `database/procedures/priomicro_basundhara_bank_virtual.sql`.

## Master options

`all=1` requests page 1 and at most 5,000 matching records; `all=0` is default. `fields=summary` requests the compact shape; `fields=full` or omission requests full. `all` also accepts true/false strings. It is supported for Branch, AcctCategory, AcctHead, AcctLedger, and all three VirtualBank lists. Determine completeness from `data.length == meta.total` and `has_more == false`; if total exceeds 5,000, fetch ordinary pages with `all=0`. Do not assume 5,000 means complete. `categ_id` on AcctLedger filters the ledger's main head category before pagination; AcctHead also accepts it.

Exact summary field names:

- AcctCategory: `categ_id`, `categ_code`, `categ_name`, `categy_type`.
- AcctHead: `mainhd_id`, `mainhd_code`, `mainhd_name`, `categ_id`, `categ_code`, `categ_name`, `categy_type`, `is_active` (same projection as full).
- AcctLedger: `ledger_id`, `ledger_code`, `ledger_name`, `ledger_type`, `mainhd_id`, `mainhd_code`, `mainhd_name`, `categ_id`, `categ_code`, `categ_name`, `categy_type`, `is_active`.
- Branch: `branch_id`, `org_id`, `branch_code`, `branch_name`, `is_head`, `is_active`.
- VirtualBankList: `bank_id`, `bank_name`, `bank_short_name`.
- VirtualBankConfigList: `id`, `bank_id`, `bank_name`, `config_name`, `branch_code`, `ifsc_code`, `account_no`, `purpose_cd`, `is_active`.
- VirtualBankMappingList: `id`, `virtual_id`, `org_branch_id`, `branch_code`, `branch_name`, `bank_id`, `bank_name`, `config_name`, `is_active`.

## KYC counts

`include_status_counts=1` adds integer `meta.counts.pending`, `verified`, `rejected`. Counts apply the same member_kyc_id, member_id, branch, doc_type_cd, is_active and keyword filters, but ignore `verify_status`; `meta.total` and `data` still apply the selected status. With no records in the underlying filtered set all counts are 0. If the selected tab is empty other counts can remain positive. Illustrative complete response:

```json
{"success":true,"message":"Member KYC documents retrieved successfully","data":[],"meta":{"total":0,"page":1,"per_page":50,"last_page":1,"has_more":false,"counts":{"pending":0,"verified":7,"rejected":3}}}
```

## General Ledger opening workspace

GET `/api/OpeningLedgerBalanceList`: `include_unentered=1` or `mode=workspace` enables workspace; `mode=saved` is the saved-only default unless include_unentered is true. `id`, `ledger_id`, `categ_id`, `mainhd_id`, `subledg_id` are positive integers; `year_id` and `branch_id` are 1–32767; `balance_type` is `DR`/`CR`; `keyword` or alias `search` has max length 150. All filters optional. Year defaults to active year when both year and id are absent. In workspace mode, omitted branch resolves to the first active core branch ordered by head then ID, not all branches; pass an explicit permitted branch. Saved-only mode can span branches for head/admin when no branch supplied. Year and branch can be null if no default exists; verify selection before saving.

Rows are paginated after filters. Saved rows may include subledgers; unentered rows are generated for active ledgers only when neither id nor subledg_id is supplied, and only if no saved row exists for that ledger/year/branch even for another subledger. Stable ledger identity is `ledger_id`; the complete financial identity is `(year_id, branch_id, ledger_id, subledg_id)`. `id` identifies the saved opening balance and is null for an unentered row. Use the tuple to distinguish rows, never array position or null id alone.

`open_balance` is a decimal string representing a nonnegative amount, with `balance_type` = `DR` or `CR`; there are no separate debit/credit row amounts and no signed row amount. API writes accept 0–9999999999.99 with at most two decimal places. Use decimal arithmetic, not floating point. `categy_type` is the category's default side and is not a saved amount. Summary `meta.saved_count` is an integer, `meta.total_debit`, `meta.total_credit`, `meta.difference` are decimal strings. Difference = debit minus credit, possibly negative. Totals include saved rows across all filtered pages, not merely the current page; category, head, ledger, year, branch, subledger, balance type, ID and keyword filters affect totals. Unentered zeros do not contribute. `total` includes both saved and unentered workspace rows. Search matches saved subledger names/codes as well as ledger, category, head, branch and year; unentered rows have no subledger.

Illustrative full workspace response with two rows on page 1 of 2; totals include saved rows on later pages:

```json
{"success":true,"message":"GL opening balances retrieved successfully","data":[
{"id":11,"year_id":1,"year_name":"2026-2027","start_date":"2026-04-01","end_date":"2027-03-31","branch_id":1,"branch_code":"B1","branch_name":"Example branch","ledger_id":101,"ledger_code":"L101","ledger_name":"Example debit","ledger_type":1,"mainhd_id":1,"mainhd_code":"H1","mainhd_name":"Example head","categ_id":1,"categ_code":"C1","categ_name":"Example category","categy_type":"DR","subledg_id":null,"subledg_code":null,"subledg_name":null,"open_balance":"100.00","balance_type":"DR","status":"saved"},
{"id":null,"year_id":1,"year_name":"2026-2027","start_date":"2026-04-01","end_date":"2027-03-31","branch_id":1,"branch_code":"B1","branch_name":"Example branch","ledger_id":102,"ledger_code":"L102","ledger_name":"Example unentered","ledger_type":3,"mainhd_id":1,"mainhd_code":"H1","mainhd_name":"Example head","categ_id":1,"categ_code":"C1","categ_name":"Example category","categy_type":"DR","subledg_id":null,"subledg_code":null,"subledg_name":null,"open_balance":"0.00","balance_type":"DR","status":"not_entered"}],
"meta":{"total":3,"page":1,"per_page":2,"last_page":2,"has_more":true,"saved_count":2,"total_debit":"100.00","total_credit":"40.00","difference":"60.00"}}
```

Illustrative empty workspace: `{"success":true,"message":"GL opening balances retrieved successfully","data":[],"meta":{"total":0,"page":1,"per_page":50,"last_page":1,"has_more":false,"saved_count":0,"total_debit":"0.00","total_credit":"0.00","difference":"0.00"}}`. Decimal scale emitted by SQL can depend on the driver; parse decimal strings rather than exact formatting.

Example draft reconciliation: server says debit 100.00, credit 40.00. A saved debit row originally 100.00 is edited locally to 120.00; another unentered row has draft credit 10.00. Preview = server debit + (120−100) = 120.00; server credit + (10−0) = 50.00; difference = 70.00. Track original and current contributions per unique financial identity, including side changes as subtraction from old side and addition to new side. Do not add the entire saved 120 again. After successful save, refetch the same filtered workspace and authoritative summary, reset baselines only for confirmed saved drafts, and recompute remaining deltas; concurrent users may change totals.

### Save, edit and delete

POST `OpeningLedgerBalanceAdd`: required ledger_id and open_balance; optional year_id, branch_id, subledg_id, balance_type. Success 201, saved row in data; duplicate tuple 409. POST `OpeningLedgerBalanceEdit`: same plus required id; omitted year/branch preserves old values, omitted or null subledger clears it; omitted type defaults to category. Success 200. POST `OpeningLedgerBalanceSave`: same fields with optional id, or `{ "year_id":1,"branch_id":1,"items":[{"ledger_id":101,"open_balance":"120.00","balance_type":"DR"}] }`; 1–200 items, one tenant transaction; matching tuple upserts. Single success data is row; batch data is `{ "items": [...], "count": N }`. POST `OpeningLedgerBalanceDelete` takes either `{ "id":11 }` or `{ "ids":[11,12] }`, 1–200 distinct IDs, atomic; result data has `ids` and `deleted_count`. Active ledger, subledger/branch rules, branch scope and menu create/edit/delete grants apply; out-of-scope or missing id 404, duplicates 409 and validation 422. There is no draft staging/finalize step.

## Compatibility and evidence

`USP_DEPOSIT_ACCOUNT_LIST` has 21 source parameters. `config/agent.php` defaults `AGENT_DEPOSIT_COLLECTION_TENANTS` to `priomicro_basundhara`, overridable by environment. For a schema absent from the effective allowlist the service calls the 17-parameter legacy signature only for non-expanded requests; exact_account_no or match_mode throws RuntimeException code 503. The normal DepositAccountList controller catches all Throwables and returns HTTP **500**, potentially with that exception message, so the exception code is not an HTTP 503 there. The separate AgentDepositAccountList translates its 503 to `{"success":false,"message":"Deposit installments are not available yet","errors":null,"data":null}`. Configuration membership is not deployment verification. An allowlisted 17-argument routine or a non-allowlisted 21-argument routine can fail due to argument mismatch. Other changed signatures have no general migration guard; unmigrated tenants can produce 500 or endpoint-specific failure rather than a reliable capability response. Don't silently fall back to substring for exact financial lookup.

Source defines all capabilities, while deployed procedure signatures, effective allowlist and authenticated responses are unknown for every tenant in this export. `priomicro_basundhara` is a configuration default, not verified effective runtime. The Phase02 tests use mocked middleware, services and/or PDO; they evidence call bindings, branch rejection and result mapping only, not real database behavior. No live API call, metadata inspection or disposable database test was performed for this export.

## Source and response details

Endpoint source pairs are `app/Http/Controllers/Api/MemberController.php` / `app/Services/MemberService.php`; `GroupController.php` / `GroupService.php`; `OpeningDepositController.php` / `OpeningDepositService.php`; `SavingsTransactionController.php` / `SavingsTransactionService.php`; `DepositAccountController.php` / `DepositAccountService.php`; `MemberKycController.php` / `MemberKycService.php`; `AcctLedgerController.php` / `AcctLedgerService.php`; `OpeningLedgerBalanceController.php` / `OpeningLedgerBalanceService.php`; `AcctCategoryController.php` / `AcctCategoryService.php`; `AcctHeadController.php` / `AcctHeadService.php`; `BranchController.php` / `BranchService.php`; `BankVirtualController.php` / `BankVirtualService.php`. Abbreviated controller paths are under `app/Http/Controllers/Api/`, services under `app/Services/`. Common behavior is in `app/Support/ListQuery.php`, `PaginatedProcedure.php`, `MultiResultProcedure.php` and `app/Traits/ApiResponse.php`.

SavingsCustomerList paginates customers, not account rows. Each result groups its matching accounts under `accounts`; metadata total counts distinct customers. Balances in this endpoint are mapped to PHP floats and can be null, unlike the opening ledger decimal-string contract. The savings picker fixes deposit type to savings; it can return more than one account for a customer. `OpeningDepositCustomerList` requires `cust_type_cd`; unlike most other list endpoints it accepts `keyword` but does not read the `search` alias.

Illustrative VirtualBankConfigList summary response: `{"success":true,"message":"Configurations retrieved","data":[{"id":1,"bank_id":1,"bank_name":"Example Bank","config_name":"Example","branch_code":"B1","ifsc_code":"EXAMPLE","account_no":"EXAMPLE","purpose_cd":1,"is_active":1}],"meta":{"total":1,"page":1,"per_page":50,"last_page":1,"has_more":false}}`. Illustrative VirtualBankMappingList summary response: `{"success":true,"message":"Mappings retrieved","data":[{"id":1,"virtual_id":1,"org_branch_id":1,"branch_code":"B1","branch_name":"Example branch","bank_id":1,"bank_name":"Example Bank","config_name":"Example","is_active":1}],"meta":{"total":1,"page":1,"per_page":50,"last_page":1,"has_more":false}}`. Summary and full fields are listed above. The common empty and error envelopes apply separately to each.

## Ordered source procedure signatures

These are the maintained SQL definitions, not proof of installed signatures. Calls use tenant except USP_BRANCH_LIST on core. OpeningDepositCustomerList reuses member or group list according to customer type. Inputs shown in procedure order; runtime services use prepared bound CALLs.

`USP_MEMBER_LIST` — `database/procedures/priomicro_basundhara_member.sql`

```sql
IN p_member_id INT, IN p_branch_id INT, IN p_center_id INT, IN p_group_id INT, IN p_fo_id INT, IN p_gender_cd INT, IN p_status_cd INT, IN p_keyword VARCHAR(150), IN p_page INT, IN p_per_page INT, IN p_exact_code VARCHAR(150), IN p_match_mode VARCHAR(20)
```

`USP_GROUP_LIST` — `database/procedures/priomicro_basundhara_group.sql`

```sql
IN p_group_id INT, IN p_branch_id INT, IN p_center_id INT, IN p_fo_id INT, IN p_group_type_cd INT, IN p_status_cd INT, IN p_keyword VARCHAR(150), IN p_page INT, IN p_per_page INT, IN p_exact_code VARCHAR(150), IN p_match_mode VARCHAR(20)
```

`USP_SAVINGS_CUSTOMER_LIST` — `database/procedures/priomicro_basundhara_savings_transaction_support.sql`

```sql
IN p_cust_type_cd INT, IN p_deposit_type_cd INT, IN p_branch_id INT, IN p_keyword VARCHAR(150), IN p_page INT, IN p_per_page INT, IN p_exact_account_no VARCHAR(150), IN p_match_mode VARCHAR(20)
```

`USP_DEPOSIT_ACCOUNT_LIST` — `database/procedures/priomicro_basundhara_deposit_account.sql`

```sql
IN p_account_id INT, IN p_branch_id INT, IN p_fo_id INT, IN p_scheme_id INT, IN p_deposit_type_cd INT, IN p_prod_type_cd INT, IN p_cust_type_cd INT, IN p_member_id INT, IN p_group_id INT, IN p_op_mode_cd INT, IN p_status_cd INT, IN p_is_closed TINYINT, IN p_from_date DATE, IN p_to_date DATE, IN p_keyword VARCHAR(150), IN p_page INT, IN p_per_page INT, IN p_agent_date DATE, IN p_agent_status VARCHAR(10), IN p_exact_account_no VARCHAR(150), IN p_match_mode VARCHAR(20)
```

`USP_MEMBER_KYC_LIST` — `database/procedures/priomicro_basundhara_member_kyc.sql`

```sql
IN p_member_kyc_id INT, IN p_member_id INT, IN p_branch_id INT, IN p_doc_type_cd INT, IN p_verify_status INT, IN p_is_active INT, IN p_keyword VARCHAR(150), IN p_page INT, IN p_per_page INT, IN p_include_status_counts TINYINT
```

`USP_ACCT_LEDGER_LIST` — `database/procedures/priomicro_basundhara_acct_ledger.sql`

```sql
IN p_ledger_id INT, IN p_mainhd_id INT, IN p_keyword VARCHAR(100), IN p_ledger_type TINYINT, IN p_is_active TINYINT, IN p_page INT, IN p_per_page INT, IN p_categ_name VARCHAR(100), IN p_categ_id INT, IN p_all TINYINT, IN p_fields VARCHAR(20)
```

`USP_ACCT_LEDGER_BALANCE_LIST` — `database/procedures/priomicro_basundhara_acct_ledger.sql`

```sql
IN p_id INT, IN p_year_id SMALLINT, IN p_branch_id SMALLINT, IN p_categ_id INT, IN p_mainhd_id INT, IN p_ledger_id INT, IN p_subledg_id INT, IN p_balance_type VARCHAR(2), IN p_keyword VARCHAR(150), IN p_page INT, IN p_per_page INT, IN p_include_unentered TINYINT
```

`USP_ACCT_CATEGORY_LIST` — `database/procedures/priomicro_basundhara_acct_category_head.sql`

```sql
IN p_categ_id INT, IN p_keyword VARCHAR(100), IN p_categy_type VARCHAR(2), IN p_page INT, IN p_per_page INT, IN p_all TINYINT, IN p_fields VARCHAR(20)
```

`USP_ACCT_HEAD_LIST` — `database/procedures/priomicro_basundhara_acct_category_head.sql`

```sql
IN p_mainhd_id INT, IN p_categ_id INT, IN p_keyword VARCHAR(100), IN p_is_active TINYINT, IN p_page INT, IN p_per_page INT, IN p_all TINYINT, IN p_fields VARCHAR(20)
```

`USP_BRANCH_LIST` — `database/procedures/priomicro_core_branch.sql`

```sql
IN p_org_id SMALLINT, IN p_branch_id SMALLINT, IN p_keyword VARCHAR(100), IN p_is_head TINYINT, IN p_is_active TINYINT, IN p_page INT, IN p_per_page INT, IN p_all TINYINT, IN p_fields VARCHAR(20)
```

`USP_BANK_VIRTUAL_CONFIG_LIST` — `database/procedures/priomicro_basundhara_bank_virtual.sql`

```sql
IN p_mode VARCHAR(10), IN p_org_id INT, IN p_scope_branch INT, IN p_id INT, IN p_is_active TINYINT, IN p_page INT, IN p_per_page INT, IN p_all TINYINT, IN p_fields VARCHAR(20)
```

`USP_BANK_VIRTUAL_MAPPING_LIST` — `database/procedures/priomicro_basundhara_bank_virtual.sql`

```sql
IN p_org INT, IN p_scope_branch INT, IN p_id INT, IN p_virtual INT, IN p_branch INT, IN p_active INT, IN p_page INT, IN p_per_page INT, IN p_all TINYINT, IN p_fields VARCHAR(20)
```

`USP_ACCT_LEDGER_BALANCE_SAVE` — `database/procedures/priomicro_basundhara_acct_ledger.sql`

```sql
IN p_action VARCHAR(10), IN p_org_id SMALLINT, IN p_scope_branch_id SMALLINT, IN p_id INT, IN p_ids TEXT, IN p_year_id SMALLINT, IN p_branch_id SMALLINT, IN p_ledger_id INT, IN p_subledg_id INT, IN p_open_balance DECIMAL(12,2), IN p_balance_type VARCHAR(2)
```
