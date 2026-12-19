> **Recovery notice:** Restored from the earlier sanitized frontend export; examples may be abbreviated. Read `A1_APPLICATION_INTEGRATION.md` for the current application-screen corrections and verification limits.

# Loan Application Child Records

**Ordering:** The mortgage list orders by mortgage number. Codes use natural ascending order before pagination; a record ID breaks ties.

Tabs of the application drawer: **charges, guarantors, mortgages / collateral, project, deposit freezes**. Every group has `List` (by `application_id`), `Add`, `Edit`; release / delete actions use `Status`. All rows are also returned inside `LoanApplicationGet` and (charges, guarantors, mortgages, freezes) `LoanAccountGet`.

| Endpoint | Method | Procedure | Table |
|----------|--------|-----------|-------|
| `/api/LoanApplicationChargeList` | `GET` | `USP_LOAN_APPL_CHARGE_LIST` | `mst_loan_application_charge` |
| `/api/LoanApplicationChargeAdd` / `Edit` | `POST` | `USP_LOAN_APPL_CHARGE_ADD_EDIT` | |
| `/api/LoanApplicationChargeStatus` | `POST` | `USP_LOAN_APPL_CHARGE_STATUS` | |
| `/api/LoanApplicationGuarantorList` | `GET` | `USP_LOAN_APPL_GUARANTOR_LIST` | `mst_loan_application_guarantor` |
| `/api/LoanApplicationGuarantorAdd` / `Edit` | `POST` (multipart) | `USP_LOAN_APPL_GUARANTOR_ADD_EDIT` | |
| `/api/LoanApplicationGuarantorStatus` | `POST` | `USP_LOAN_APPL_GUARANTOR_RELEASE` | |
| `/api/LoanApplicationMortgageList` | `GET` | `USP_LOAN_APPL_MORTGAGE_LIST` | `mst_loan_application_mortgage` |
| `/api/LoanApplicationMortgageAdd` / `Edit` | `POST` | `USP_LOAN_APPL_MORTGAGE_ADD_EDIT` | |
| `/api/LoanApplicationMortgageStatus` | `POST` | `USP_LOAN_APPL_MORTGAGE_RELEASE` | |
| `/api/LoanApplicationProjectList` | `GET` | `USP_LOAN_APPL_PROJECT_LIST` | `mst_loan_application_project` |
| `/api/LoanApplicationProjectAdd` / `Edit` | `POST` | `USP_LOAN_APPL_PROJECT_ADD_EDIT` | |
| `/api/LoanApplicationDepositFreezeList` | `GET` | `USP_LOAN_APPL_FREEZE_LIST` | `mst_loan_application_deposit_freeze` |
| `/api/LoanApplicationDepositFreezeAdd` / `Edit` | `POST` | `USP_LOAN_APPL_FREEZE_ADD_EDIT` | |
| `/api/LoanApplicationDepositFreezeStatus` | `POST` | `USP_LOAN_APPL_FREEZE_RELEASE` | |

Audit menu: `LoanApplication`.

### Common rules

- `List` needs `application_id` **or** the record id (`loan_charge_id`, `loan_guarantor_id`, `mortgage_id`, `project_id`, `freeze_id`; freezes also accept `deposit_account_id`). Lists are not paginated (small per application). Deposit freeze lists require `application_id` or `freeze_id`; `deposit_account_id` may be an additional filter but cannot be the sole scope.
- Child records of a **rejected** application, or of a **closed / written-off** loan, are read-only.
- `Edit`: send the id plus only the fields to change; the rest keep their current values.
- Add returns `201` with the saved row; Edit / Status return `200` with the updated row.

---

## 1. Charges

Application-stage charges are attached automatically when saving an application. New loans use slab charges and pre-cutover loans use scheme charges. Use these endpoints to add an extra charge, change an amount or record a waiver while a charge is pending. Adding a charge already agreed for slab-based disbursement returns `422`. See [Loan Disbursement](04_LoanDisbursement.md) for the saved fee terms used at payout.

| Field | Type | Add | Description |
|-------|------|-----|-------------|
| `application_id` | int | Yes | (Add only) |
| `charge_id` | int | Yes | Active `mst_loan_charges` row (once per application) |
| `charge_amount` | decimal | No | Default: charge master rate on the applied amount (% or flat, capped at max) |
| `tax_amount` | decimal | No | Default: charge `Tax_Prcent` on the charge amount |
| `waived_amount` | decimal | No | ≤ total charge |
| `waiver_reason` | string | When waived | Max 250 |

```json
{ "application_id": 13, "charge_id": 3, "waived_amount": 7.61, "waiver_reason": "Festival offer" }
```

Edit: `{ "loan_charge_id": 21, "charge_amount": 500 }`. Only pending (`tr_status_cd = 1` Entered) charges can be edited.

Status (delete a pending charge): `{ "loan_charge_id": 21, "tr_status_cd": 5 }`. Collected charges cannot be deleted.

### List item

```json
{
  "loan_charge_id": 21, "loan_application_id": 13, "charge_id": 8, "charge_name": "test charge",
  "figure_cd": 1, "figure": "Percentage", "charge_rate": 6,
  "deduct_during_cd": 4, "deduct_during": "Before Disbursement Stage", "is_refundable": false,
  "charge_amount": 2280, "tax_amount": 273.6, "total_charge": 2553.6, "waived_amount": 0, "net_amount": 2553.6,
  "waiver_reason": null, "voucher_id": 25, "voucher_no": "JV-2026-00005",
  "tr_status_cd": 2, "tr_status": "Approved",
  "created_by": 1, "created_by_name": "Example Person", "created_at": "28/10/2026 13:19:22"
}
```

`tr_status_cd`: 1 pending, 2 collected (with the disbursement voucher), 5 deleted.

---

## 2. Guarantors

| Field | Type | Add | Description |
|-------|------|-----|-------------|
| `application_id` | int | Yes | (Add only) |
| `guarantor_id` | int | Yes | Active member; not the borrower / a joint applicant / a borrowing member of this application; once per application |
| `relationship_with_borrower` | string | No | Max 50 |
| `guarantee_amount` | decimal | No | ≥ 0 |
| `consent_date` | datetime | No | Not in the future |
| `consent_document` | file | No | `multipart/form-data`; pdf / jpg / jpeg / png, max 5 MB |
| `consent_document_path` | string | No | Alternative to the file: an already stored relative path (max 100) |
| `remarks` | string | No | Max 200 |

```bash
curl -X POST "http://116.193.129.229:8080/api/LoanApplicationGuarantorAdd" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json" \
  -F application_id=13 -F guarantor_id=9042 -F relationship_with_borrower=Neighbour \
  -F guarantee_amount=12000 -F consent_date=28/10/2026 -F consent_document=@consent.pdf
```

Edit: `loan_guarantor_id` + fields (a new file replaces the document). Released guarantors cannot be edited.

Status (release): `{ "loan_guarantor_id": 4, "remarks": "Replaced" }`. Not allowed while the loan is active — guarantors are released automatically on loan closure.

### List item

```json
{
  "loan_guarantor_id": 4, "loan_application_id": 13, "guarantor_id": 9042, "ref_code": "CUST-2026-0005",
  "guarantor_name": "FDSA", "mobile_no": "REDACTED", "relationship_with_borrower": "Neighbour",
  "guarantee_amount": 12000, "consent_date": "28/10/2026 00:00:00",
  "consent_document_path": "loan/guarantor/20261028075020_q7ma01ku.pdf",
  "consent_document_url": "http://116.193.129.229:8080/storage/loan/guarantor/20261028075020_q7ma01ku.pdf",
  "release_date": null, "release_by": null, "release_by_name": null, "remarks": null,
  "created_by": 1, "created_by_name": "Example Person", "created_at": "28/10/2026 13:19:22"
}
```

---

## 3. Mortgages / collateral

| Field | Type | Add | Description |
|-------|------|-----|-------------|
| `application_id` | int | Yes | (Add only) |
| `collateral_type_cd` | int | Yes | Group 44 |
| `mortgage_description` | string | Yes | Max 250 |
| `ownership_type_cd` | int | No | Group 45 |
| `market_value` | decimal | No | > 0 when sent |
| `mortgage_execution_date` | date | No | Not in the future |
| `expiry_date` | date | No | After the execution date |

`mortgage_no` is generated (`MG-00001`).

```json
{ "application_id": 13, "collateral_type_cd": 4, "mortgage_description": "Gold chain 20g", "ownership_type_cd": 1, "market_value": 85000, "mortgage_execution_date": "28/10/2026" }
```

Status (release): `{ "mortgage_id": 2, "release_reason": "Loan closed" }`. Not allowed while the loan is active (released automatically on closure).

### List item

```json
{
  "mortgage_id": 2, "mortgage_no": "MG-00001", "loan_application_id": 13,
  "collateral_type_cd": 4, "collateral_type": "Jewellery", "mortgage_description": "Gold chain 20g",
  "ownership_type_cd": 1, "ownership_type": "Self", "market_value": 85000,
  "expiry_date": null, "mortgage_execution_date": "28/10/2026",
  "release_date": null, "released_by": null, "released_by_name": null, "release_reason": null,
  "created_by": 1, "created_by_name": "Example Person", "created_at": "28/10/2026 13:19:22", "updated_at": null
}
```

---

## 4. Project

One project per application (`Add` again → *The application already has a project; edit it instead*).

| Field | Type | Add | Description |
|-------|------|-----|-------------|
| `application_id` | int | Yes | (Add only) |
| `project_name` | string | Yes | Max 150 |
| `project_category`, `business_activity` | string | No | Max 150 |
| `project_address` | string | No | |
| `latitude` / `longitude` | decimal | No | −90..90 / −180..180 |
| `existing_project` | bool | No | |
| `project_start_date` | date | No | |
| `total_project_cost`, `applicant_contribution`, `other_funding`, `proposed_loan_amount` | decimal | No | ≥ 0; contribution + other + proposed loan ≤ total cost |
| `expected_monthly_net_income`, `existing_monthly_income` | decimal | No | ≥ 0 |

```json
{ "application_id": 13, "project_name": "Dairy unit", "project_category": "Agriculture", "business_activity": "Cattle rearing", "total_project_cost": 60000, "applicant_contribution": 20000, "proposed_loan_amount": 40000, "expected_monthly_net_income": 8000 }
```

List item keys: `project_id, loan_application_id, project_category, project_name, business_activity, project_address, latitude, longitude, existing_project, project_start_date, total_project_cost, applicant_contribution, other_funding, proposed_loan_amount, expected_monthly_net_income, existing_monthly_income, created_by, created_by_name, created_at`.

---

## 5. Deposit freezes (lien on deposits)

| Field | Type | Add | Description |
|-------|------|-----|-------------|
| `application_id` | int | Yes | (Add only) |
| `deposit_account_id` | int | Yes | Open deposit account of the borrower (individual: primary / joint holder; group: the group or a member on the application). Cannot change on Edit. |
| `freeze_type_cd` | int | Yes | `1` Full (whole available balance) / `2` Partial |
| `freeze_amount` | decimal | Yes | > 0; for partial freezes it must not exceed available balance. For full freezes the procedure ignores this required input and freezes the full available amount. |

- On a savings (SB) account the frozen amount is taken out of the available balance and given back on release; on a term deposit the lien is recorded only.
- `freeze_reference_no` is generated (`DF-000001`). There is no client idempotency key. After an uncertain Add, read by `application_id` and `deposit_account_id`, inspect active records and seek operator reconciliation before retrying. Add/edit now requires a database transaction and serializes competing freezes on the deposit account; lock conflicts can still require an explicit retry after reconciliation.

```json
{ "application_id": 13, "deposit_account_id": 17, "freeze_type_cd": 2, "freeze_amount": 2000 }
```

Status (release): `{ "freeze_id": 3, "release_reason": "Loan closed" }`. Not allowed while the loan is active unless `"force": true` (deliberate override; normally freezes are released on closure).

List item keys: `freeze_id, loan_application_id, application_no, deposit_account_id, deposit_appl_no, holder_name, deposit_type_cd, deposit_type, deposit_account_no, current_balance, available_balance, freeze_reference_no, freeze_type_cd, freeze_type, freeze_amount, freeze_date, freeze_status_cd, freeze_status, release_date, release_by, release_by_name, release_reason, created_by, created_by_name, created_at, updated_at`.

---

## Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Application / charge / guarantor (member) / mortgage / project / freeze / deposit account not found |
| `422` | Missing `application_id` on List; validation; application rejected or loan closed; charge not active / already on the application / not pending; waiver without reason or above the total; guarantor is the borrower or already added; release while the loan is active; invalid collateral / ownership type; expiry before execution; project already exists or amounts above total cost; deposit account not the borrower's / closed / already frozen; freeze above available balance |

**Code ordering:** Application charges are ordered by voucher number; deposit freezes are ordered by freeze reference and application number. Code comparisons use natural ascending order.
