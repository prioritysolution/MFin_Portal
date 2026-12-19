# LoanScheme API

**Ordering:** The scheme list orders by scheme, loan-ledger, interest-ledger and overdue-ledger codes. Codes use natural ascending order before pagination; a record ID breaks ties.

Loan scheme master (`priomicro_basundhara.mst_loan_scheme`). Code fields are validated against `mst_appl_options` (see [ApplOptions.md](ApplOptions.md)); ledgers against `mst_acct_ledger`.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanSchemeList` | `GET` | `USP_LOAN_SCHEME_LIST` |
| `/api/LoanSchemeAdd` | `POST` | `USP_LOAN_SCHEME_ADD_EDIT` (ADD) |
| `/api/LoanSchemeEdit` | `POST` | `USP_LOAN_SCHEME_ADD_EDIT` (EDIT) |
| `/api/LoanSchemeStatus` | `POST` | `USP_LOAN_SCHEME_STATUS` |

| Item | Value |
|------|-------|
| Auth | `Authorization: Bearer {token}` |
| Database | `priomicro_basundhara` (tenant) |
| Table | `mst_loan_scheme` |
| Auto code | `USP_CODE_SERIES_GENERATE('loan_scheme')` → e.g. `LS-0001` |

`Scheme_Code` is **always** generated from `mst_code_series` (`module_key = loan_scheme`) on Add, and cannot be changed on Edit. Prefix / padding can be configured via `CodeSeriesUpdate` (generated code must fit 25 chars).

### Option code mapping (`mst_appl_options`)

| Field | `Opt_Grp_Id` | Dropdown API |
|-------|--------------|--------------|
| `product_type_cd` | 17 (Loan Product Type) | `GET /api/ApplOptionsList?opt_grp_id=17` |
| `repay_type_cd` | 18 (Loan Repay Type) | `GET /api/ApplOptionsList?opt_grp_id=18` |
| `intt_type_cd` | 19 (Loan Interest Type) | `GET /api/ApplOptionsList?opt_grp_id=19` |
| `capitalisation_on_cd` | 20 (Loan Intt Capitalisation On) | `GET /api/ApplOptionsList?opt_grp_id=20` |
| `overdue_on_cd` | 21 (Loan Overdue On) | `GET /api/ApplOptionsList?opt_grp_id=21` |
| `repay_schedule_cd` | 22 (Loan Repay Schedule On) | `GET /api/ApplOptionsList?opt_grp_id=22` |

Only **active** options are accepted on Add/Edit. List responses include the matching `*_desc` labels.

### Flags and dependent fields

Dependent fields are required when their flag is `true`, and are saved as `null` when the flag is `false` (any value sent is ignored).

| Flag | Dependent fields |
|------|------------------|
| `is_intt_capitalisation` | `capitalisation_on_cd` (required) |
| `is_incentive` | `incentive_day` (required, ≥ 1), `incentive_rate` (required, 0 – 100) |
| `is_overdue` | `overdue_on_cd` (required), `overdur_rate` (required, 0 – 100), `repay_grace_days` (optional, ≥ 0) |
| `is_npa` | `npa_after_days` (required, ≥ 1) |

`LoanSchemeList` provides `default_repay_duration_cd` for the application form: schedule codes 1 and 2 map to duration codes 1 and 2, and schedule codes 3 and 4 map to duration code 4. Unknown or missing schedules return `null`. Send the selected duration code to the application and quote APIs; the server validates it against the scheme.

`is_mortgage_reqd` and `is_guarantor_reqd` are `true`, `false`, or `null` when the stored requirement is unknown or unrecognized. False means not required, not prohibited. `field_coll_allow` defaults to `false`.

### Ledger mapping (`mst_acct_ledger`)

| Field | Column | Meaning | Dropdown API |
|-------|--------|---------|--------------|
| `loan_ledger` | `Loan_Ledger` | Assets category, Others type (`3`) | `GET /api/AcctLedgerList?categ_name=Assets&ledger_type=3&is_active=1&per_page=200` |
| `intt_ledger` | `Intt_Ledger` | Income category, Others type (`3`) | `GET /api/AcctLedgerList?categ_name=Income&ledger_type=3&is_active=1&per_page=200` |
| `odintt_ledger` | `OdIntt_Ledger` | Income category, Others type (`3`) | Same Income lookup |

- Each ledger is optional; when given it must exist (`404`) and be active (`422`). On Edit, a ledger already linked to the scheme is accepted even if it was deactivated later.
- On both Add and Edit, every supplied ledger must also have `Ledger_Type = 3` (group 52, Others). Its main head must link to the **Assets** category for `loan_ledger`, or **Income** for `intt_ledger` / `odintt_ledger`. A missing main head/category, null/wrong type, wrong category, or an existing saved mapping that no longer qualifies returns `422`. Clear or replace such a mapping before saving. Null ledger selections remain allowed.
- Category identity uses the existing tenant category's exact trimmed name, case-insensitively (`Assets` / `Income`); no tenant-specific IDs are hard-coded. `Categy_Type` stores DR/CR in the verified tenant and must not be used as the Assets/Income classification. Renaming one of these categories requires updating this rule and the lookup query together.
- The three ledgers must be different from each other.
- `USP_LOAN_SCHEME_ADD_EDIT` holds shared locks on the selected ledger, main head and category until the existing caller-owned tenant transaction ends. No new procedure, transaction owner, or business-data migration is introduced. Its 27 arguments and `status`, `scheme_id`, `scheme_code`, `message` result remain unchanged.

The existing ledger lookup now accepts `categ_name` and filters in SQL before pagination. Follow pagination; do not filter only the first page in the browser. Loan scheme read permission allows this lookup without granting ledger writes. The frontend adapter (outside this checkout) must forward `categ_name`, `ledger_type=3`, and `is_active=1` for these dropdowns. Preserve saved inactive selections for display on Edit; the existing inactive-ledger exception only applies to that same linked ledger and still requires the correct category/type.

List responses include, for each ledger, its details from `mst_acct_ledger` (code, name, type, active flag) and its main head from `mst_acct_head`: `loan_ledger_*`, `intt_ledger_*`, `odintt_ledger_*`.

### Business rules

- `scheme_name` is unique (case-insensitive, trimmed).
- `roi_percent` is required, 0 – 100.

### Columns

`Scheme_Id`, `Scheme_Name`, `Scheme_Code`, `Product_Type_Cd`, `Repay_Type_Cd`, `RoI_Percent`, `Intt_Type_Cd`, `Repay_Schedule_Cd`, `Is_Intt_Capitalisation`, `Capitalisation_On_Cd`, `Is_Incentive`, `Incentive_Day`, `Incentive_Rate`, `Is_Overdue`, `Repay_Grace_Days`, `OverdueOn_Cd`, `Overdur_Rate`, `Is_NPA`, `NPA_After_Days`, `Is_Mortgage_Reqd`, `Is_Guarantor_Reqd`, `Loan_Ledger`, `Intt_Ledger`, `OdIntt_Ledger`, `Field_Coll_Allow`, `Is_Active`, `Created_By`, `Created_At`, `Updated_By`, `Updated_At`

---

## 1. LoanSchemeList

```
GET /api/LoanSchemeList
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `page` / `per_page` | int | No | Pagination (default 50, max 200) |
| `scheme_id` | int | No | Exact id |
| `keyword` / `search` / `scheme_name` | string | No | Partial match on scheme name or code |
| `product_type_cd` | int | No | Filter by product type |
| `repay_type_cd` | int | No | Filter by repay type |
| `is_active` / `status` | int | No | `1` / `0` |

```bash
curl -X GET "http://116.193.129.229:8080/api/LoanSchemeList?is_active=1&keyword=jlg" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"
```

### Success `200`

```json
{
  "success": true,
  "message": "Loan schemes retrieved successfully",
  "data": [
    {
      "scheme_id": 1,
      "scheme_code": "LS-0001",
      "scheme_name": "Group JLG Loan",
      "product_type_cd": 4,
      "product_type_desc": "Short Term",
      "repay_type_cd": 1,
      "repay_type_desc": "EMI Based",
      "roi_percent": 24,
      "intt_type_cd": 2,
      "intt_type_desc": "Month Basis",
      "repay_schedule_cd": 2,
      "repay_schedule_desc": "Weekly",
      "default_repay_duration_cd": 2,
      "is_intt_capitalisation": true,
      "capitalisation_on_cd": 2,
      "capitalisation_on_desc": "Month End",
      "is_incentive": true,
      "incentive_day": 5,
      "incentive_rate": 1,
      "is_overdue": true,
      "repay_grace_days": 7,
      "overdue_on_cd": 2,
      "overdue_on_desc": "EMI Amount",
      "overdur_rate": 2,
      "is_npa": true,
      "npa_after_days": 90,
      "is_mortgage_reqd": false,
      "is_guarantor_reqd": true,
      "loan_ledger": 1,
      "loan_ledger_code": "LD-0005",
      "loan_ledger_name": "JLG Loan Principal",
      "loan_ledger_type": 3,
      "loan_ledger_mainhd_id": 1,
      "loan_ledger_mainhd_name": "Loans & Advances",
      "loan_ledger_is_active": true,
      "intt_ledger": 4,
      "intt_ledger_code": "LD-0006",
      "intt_ledger_name": "JLG Loan Interest",
      "intt_ledger_type": 3,
      "intt_ledger_mainhd_id": 3,
      "intt_ledger_mainhd_name": "Interest Income",
      "intt_ledger_is_active": true,
      "odintt_ledger": 5,
      "odintt_ledger_code": "LD-0007",
      "odintt_ledger_name": "JLG Overdue Interest",
      "odintt_ledger_type": 3,
      "odintt_ledger_mainhd_id": 3,
      "odintt_ledger_mainhd_name": "Interest Income",
      "odintt_ledger_is_active": true,
      "field_coll_allow": true,
      "is_active": true,
      "created_by": 1,
      "created_at": "01/10/2026 11:35:09",
      "updated_by": null,
      "updated_at": null
    }
  ],
  "meta": { "total": 1, "page": 1, "per_page": 50, "last_page": 1, "has_more": false }
}
```

---

## 2. LoanSchemeAdd

```
POST /api/LoanSchemeAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `scheme_name` | string | Yes | Max 150, unique |
| `product_type_cd` | int | Yes | Group 17 |
| `repay_type_cd` | int | Yes | Group 18 |
| `roi_percent` | decimal | Yes | 0 – 100, max 2 decimals |
| `intt_type_cd` | int | Yes | Group 19 |
| `repay_schedule_cd` | int | Yes | Group 22 |
| `is_intt_capitalisation` | bool | No | Default `false` |
| `capitalisation_on_cd` | int | If capitalisation | Group 20 |
| `is_incentive` | bool | No | Default `false` |
| `incentive_day` | int | If incentive | 1 – 127 |
| `incentive_rate` | decimal | If incentive | 0 – 100 |
| `is_overdue` | bool | No | Default `false` |
| `repay_grace_days` | int | No | ≥ 0 (saved only when overdue) |
| `overdue_on_cd` | int | If overdue | Group 21 |
| `overdur_rate` | decimal | If overdue | 0 – 100 |
| `is_npa` | bool | No | Default `false` |
| `npa_after_days` | int | If NPA | ≥ 1 |
| `is_mortgage_reqd` | bool | No | Default `false` |
| `is_guarantor_reqd` | bool | No | Default `false` |
| `loan_ledger` | int | No | `mst_acct_ledger.Ledger_Id` |
| `intt_ledger` | int | No | `mst_acct_ledger.Ledger_Id` |
| `odintt_ledger` | int | No | `mst_acct_ledger.Ledger_Id` |
| `field_coll_allow` | bool | No | Default `false` |
| `is_active` | bool | No | Default `true` |

`scheme_code` is not accepted; it is generated.

```json
{
  "scheme_name": "Group JLG Loan",
  "product_type_cd": 4,
  "repay_type_cd": 1,
  "roi_percent": 24,
  "intt_type_cd": 2,
  "repay_schedule_cd": 2,
  "is_intt_capitalisation": true,
  "capitalisation_on_cd": 2,
  "is_overdue": true,
  "repay_grace_days": 7,
  "overdue_on_cd": 2,
  "overdur_rate": 2,
  "is_npa": true,
  "npa_after_days": 90,
  "is_guarantor_reqd": true,
  "loan_ledger": 1,
  "intt_ledger": 4,
  "field_coll_allow": true
}
```

### Success `201`

Returns the created scheme row (same shape as list item), including the generated `scheme_code`.

---

## 3. LoanSchemeEdit

```
POST /api/LoanSchemeEdit
```

Same fields as Add, plus `scheme_id` (required). Full update: omitted optional fields are saved as `null` / `false`, except `is_active` which keeps its current value when omitted. `scheme_code` never changes.

### Success `200`

Returns the updated scheme row.

---

## 4. LoanSchemeStatus (Active / Inactive)

```
POST /api/LoanSchemeStatus
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `scheme_id` | int | Yes | Primary key |
| `is_active` | bool | Yes | `true` / `1` = activate, `false` / `0` = deactivate |

```json
{ "scheme_id": 1, "is_active": false }
```

### Success `200`

Returns the scheme row with the new `is_active`. Setting the current status again returns `200` with `"Loan scheme is already active|inactive"`.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Loan scheme / ledger not found |
| `422` | Validation, duplicate name, invalid option code, missing dependent field, inactive or duplicate ledger, code series problem |

---

## Sources

- Code series: `database/seeders/priomicro_basundhara_loan_scheme.sql` (`loan_scheme`, prefix `LS-`)
- Procedures: `database/procedures/priomicro_basundhara_loan_scheme.sql`
