> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

# Loan Monitoring: PAR / NPA, Defaulters, Reports, Dashboard

**Ordering:** The defaulter and overdue lists order by loan account number. Codes use natural ascending order before pagination; a record ID breaks ties.

Screens: **PAR / NPA monitor** (`/lms/par`), **Defaulters**, **Portfolio reports** (`/lms/reports`), **LOS / LMS dashboard** KPI cards.

Tables: `mst_loan_account` (`Is_NPA`, `Is_Defaulter` flags), `trans_loanac_schedule`, `trans_loan_collection`, `mst_loan_account_disbursement`, `mst_loan_application_guarantor`.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanParSummary` | `GET` | `USP_LOAN_PAR_SUMMARY` |
| `/api/LoanNpaMark` | `POST` | `USP_LOAN_NPA_MARK` |
| `/api/LoanDefaulterMark` | `POST` | `USP_LOAN_DEFAULTER_MARK` |
| `/api/LoanDefaulterList` | `GET` | `USP_LOAN_DEFAULTER_LIST` |
| `/api/LoanPortfolioReport` | `GET` | `USP_LOAN_PORTFOLIO_REPORT` |
| `/api/LoanDashboardSummary` | `GET` | `USP_LOAN_DASHBOARD_SUMMARY` |

Audit menus: `LoanNpa`, `LoanDefaulter`.

---

## 1. LoanParSummary

Active, disbursed loans aged by DPD as on a date.

```
GET /api/LoanParSummary?as_on_date=28/10/2026&branch_id=2
```

| Query | Type | Description |
|-------|------|-------------|
| `as_on_date` | date | Default today |
| `branch_id`, `scheme_id` | int | |

```json
{
  "success": true,
  "message": "PAR summary retrieved successfully",
  "data": {
    "as_on_date": "28/10/2026",
    "total_accounts": 4,
    "total_portfolio": 120000,
    "par30_amount": 30500,
    "par30_percent": 25.42,
    "npa_amount": 0,
    "npa_percent": 0,
    "provision_required": 8001.4,
    "buckets": [
      { "bucket": "current",     "label": "0 DPD", "min_dpd": 0,  "max_dpd": 0,    "accounts": 3, "outstanding": 89500, "percent": 74.58, "provision_rate": 0.4, "provision_amount": 358 },
      { "bucket": "par_1_30",    "label": "1-30",  "min_dpd": 1,  "max_dpd": 30,   "accounts": 0, "outstanding": 0,     "percent": 0,     "provision_rate": 5,   "provision_amount": 0 },
      { "bucket": "par_31_60",   "label": "31-60", "min_dpd": 31, "max_dpd": 60,   "accounts": 0, "outstanding": 0,     "percent": 0,     "provision_rate": 25,  "provision_amount": 0 },
      { "bucket": "par_61_90",   "label": "61-90", "min_dpd": 61, "max_dpd": 90,   "accounts": 1, "outstanding": 30500, "percent": 25.42, "provision_rate": 50,  "provision_amount": 15250 },
      { "bucket": "npa_90_plus", "label": "90+",   "min_dpd": 91, "max_dpd": null, "accounts": 0, "outstanding": 0,     "percent": 0,     "provision_rate": 100, "provision_amount": 0 }
    ]
  }
}
```

- `par30_amount` = outstanding of loans with DPD > 30.
- `npa_amount` = outstanding of loans in bucket `npa` (DPD ≥ scheme NPA days, or flagged NPA).
- Provision rates 0.4 / 5 / 25 / 50 / 100 % are fixed in the procedure (change there if the policy differs).
- Drill-down: `LoanBookList?bucket=par_61_90` (see [05](05_LoanBook.md)).

---

## 2. LoanNpaMark / LoanDefaulterMark

Manual flags on an **active** loan account.

```json
{ "loan_account_id": 7, "is_npa": true, "remarks": "Board decision 10/2026" }
```

```json
{ "loan_account_id": 7, "is_defaulter": true, "remarks": "3 missed meetings" }
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_account_id` | int | Yes | Active loan |
| `is_npa` / `is_defaulter` | bool | Yes | `true` set / `false` remove |
| `remarks` | string | No | Max 250; kept in the audit log only |

### Success `200`

Message *Loan marked as NPA* / *NPA flag removed* / *Loan marked as defaulter* / *Defaulter flag removed*; `data` = the updated `LoanBookList` row.

---

## 3. LoanDefaulterList

Loans flagged as defaulter, with the guarantors to contact.

| Query | Type | Description |
|-------|------|-------------|
| `branch_id`, `fo_id`, `scheme_id` | int | |
| `ln_status_cd` | int | Group 40 |
| `as_on_date` | date | |
| `keyword` / `search` | string | Loan account no, member / group name, mobile |
| `page` / `per_page` | int | |

```json
{
  "loan_account_id": 7, "loan_account_no": "LN-2026-00003",
  "member_id": 9043, "member_name": "Example Person", "mobile_no": "REDACTED",
  "scheme_name": "test 1", "loan_date": "28/06/2026", "loan_amount": 40000, "disbursed_amount": 40000,
  "principal_outstanding": 30500, "overdue_principal": 5800, "overdue_interest": 1100, "penalty_due": 120, "total_overdue": 7020,
  "oldest_due_date": "28/08/2026", "dpd": 61, "bucket": "par", "is_npa": false,
  "ln_status_cd": 1, "ln_status": "Active",
  "guarantor_names": "Example Person", "guarantor_mobiles": "REDACTED",
  "branch_id": 2, "branch_name": "Salt Lake Branch", "fo_id": 2, "fo_name": "Example Person"
}
```

Ordered by DPD (highest first). `guarantor_names` / `guarantor_mobiles` are comma-separated, unreleased guarantors only.

---

## 4. LoanPortfolioReport

```
GET /api/LoanPortfolioReport?report=demand_vs_collection&from_date=01/10/2026&to_date=31/10/2026&format=json
```

| Query | Type | Required | Description |
|-------|------|----------|-------------|
| `report` | string | Yes | `disbursement`, `collection`, `demand_vs_collection`, `outstanding`, `par`, `scheme_wise` |
| `from_date` / `to_date` | date | No | Period reports (disbursement, collection, demand_vs_collection): default first of the month → today. Snapshot reports (outstanding, par, scheme_wise): as on `to_date` (default today) |
| `branch_id`, `scheme_id` | int | No | |
| `format` | string | No | `json` (default), `csv`, `xlsx` (file download, columns = the JSON keys). PDF is not supported. |

JSON response:

```json
{
  "success": true,
  "message": "Report generated successfully",
  "data": {
    "report": "demand_vs_collection",
    "from_date": "01/10/2026",
    "to_date": "31/10/2026",
    "rows": [
      { "period": "2026-10", "branch_id": 2, "branch_name": "Salt Lake Branch", "demand_principal": 5800, "demand_interest": 1100, "demand_total": 6900, "collected_principal": 2913.84, "collected_interest": 570, "collected_penalty": 0, "collected_total": 3483.84, "collection_efficiency_percent": 50.49 }
    ]
  }
}
```

Columns per report:

| Report | Row keys |
|--------|----------|
| `disbursement` | `disbursement_date, branch_id, branch_name, scheme_id, scheme_name, disbursement_count, gross_amount, charge_deduction, other_deduction, net_amount` (approved disbursements, by date / branch / scheme) |
| `collection` | `collection_date, branch_id, branch_name, scheme_id, scheme_name, collection_count, principal_collected, interest_collected, penalty_collected, total_collected` (approved receipts excl. adjustments, by effect date) |
| `demand_vs_collection` | `period (YYYY-MM), branch_id, branch_name, demand_principal, demand_interest, demand_total, collected_principal, collected_interest, collected_penalty, collected_total, collection_efficiency_percent` |
| `outstanding` | `branch_id, branch_name, scheme_id, scheme_name, fo_id, fo_name, accounts, disbursed_amount, principal_outstanding, overdue_amount, overdue_accounts` |
| `par` | `branch_id, branch_name, accounts, total_outstanding, current_outstanding, par_1_30, par_31_60, par_61_90, npa_90_plus, par30_percent` |
| `scheme_wise` | `scheme_id, scheme_code, scheme_name, accounts, active_accounts, closed_accounts, sanctioned_amount, disbursed_amount, principal_outstanding, total_collected` |

`collection_efficiency_percent` = (principal + interest collected) / (principal + interest demand, net of waivers) × 100; `null` when there is no demand.

Download example:

```bash
curl -L -o loan_par.xlsx "http://116.193.129.229:8080/api/LoanPortfolioReport?report=par&format=xlsx" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

---

## 5. LoanDashboardSummary

One row of KPI cards for the LOS and LMS dashboards.

```
GET /api/LoanDashboardSummary?branch_id=2&as_on_date=28/10/2026
```

```json
{
  "success": true,
  "message": "Lending dashboard retrieved successfully",
  "data": {
    "as_on_date": "28/10/2026",
    "field_verification_count": 1,
    "approval_count": 0,
    "sanctioned_count": 1,
    "disbursed_count": 3,
    "rejected_count": 1,
    "sanctioned_this_month_count": 2, "sanctioned_this_month_amount": 73500,
    "disbursed_this_month_count": 2, "disbursed_this_month_amount": 71500,
    "collection_due_today": 0,
    "total_due_incl_overdue": 7020,
    "collected_today": 6483.84,
    "collected_this_month": 6483.84,
    "demand_this_month": 6900,
    "collection_efficiency_percent": 50.49,
    "active_loans": 4,
    "total_outstanding": 120000,
    "par30_percent": 25.42,
    "npa_percent": 0,
    "pending_collection_approvals": 0,
    "pending_disbursement_approvals": 0
  }
}
```

- Stage counts (`field_verification_count` … `rejected_count`) use the same stage logic as `LoanApplicationList?stage=` (see [01](01_LoanApplication.md)).
- `collection_efficiency_percent` (month) = principal + interest collected this month / demand due this month to date.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Loan account not found (mark) |
| `422` | Validation (`report` / `format` value, `to_date` before `from_date`, flag missing); loan account not active (mark) |
| `500` | Unexpected report failure |
