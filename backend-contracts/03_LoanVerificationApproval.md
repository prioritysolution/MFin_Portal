> **Prompt 6 export notice:** This is a copy of existing documentation, not a fully reverified contract. Read `PROMPT_6_API_INTEGRATION_GUIDE.md` first; its source-checked corrections take precedence. Examples here can be abbreviated or stale. Do not assume a complete schedule from an abbreviated sample.

# Field Verification, Sanction Preview & Approval

**Ordering:** The inspection list orders by application and field-officer codes; the approval list orders by application and loan account codes. Codes use natural ascending order before pagination; a record ID breaks ties.

Screens: **Field Verification** (`/los/field-verification`), **Approval / Sanction** (`/los/approval`, incl. the Key Fact Statement panel).

Tables: `mst_loan_application_inspection`, `mst_loan_application_approval`; approval opens `mst_loan_account` (existing `USP_LOAN_ACCOUNT_ADD_EDIT`) and writes `trans_loanac_schedule`.

| Endpoint | Method | Procedure |
|----------|--------|-----------|
| `/api/LoanInspectionList` | `GET` | `USP_LOAN_INSPECTION_LIST` |
| `/api/LoanInspectionPhotoGet` | `GET` | `USP_LOAN_INSPECTION_LIST` (protected local binary stream) |
| `/api/LoanInspectionAdd` | `POST` (multipart) | `USP_LOAN_INSPECTION_ADD_EDIT` (ADD) |
| `/api/LoanInspectionEdit` | `POST` (multipart) | `USP_LOAN_INSPECTION_ADD_EDIT` (EDIT) |
| `/api/LoanSanctionPreview` | `GET` | `USP_LOAN_SANCTION_PREVIEW` |
| `/api/LoanApprovalList` | `GET` | `USP_LOAN_APPROVAL_LIST` |
| `/api/LoanApprovalAdd` | `POST` | `USP_LOAN_APPROVAL_ADD` → `USP_LOAN_ACCOUNT_ADD_EDIT` → `USP_LOAN_SCHEDULE_GENERATE` |

Audit menus: `LoanInspection`, `LoanApproval`, `LoanAccount`.

### Flow

```
Submitted application ──(LoanInspectionAdd, result 1 Positive)──► stage "approval"
        │                         result 2 Negative / 3 Re-Inspection keep it in "field_verification"
        ▼
LoanSanctionPreview (KFS, nothing saved) ──► LoanApprovalAdd
        approval_status_cd 1 Approved   → application Approved (2), loan account opened, schedule generated
        approval_status_cd 2 Rejected   → application Rejected (3)
        approval_status_cd 3 Revision   → application Resubmission (4) (edit and resubmit)
```

---

## 1. LoanInspectionList

```
GET /api/LoanInspectionList
```

| Query | Type | Description |
|-------|------|-------------|
| `pending_only` | bool | `true`: Submitted / Resubmission applications without a loan account that have **no inspection yet** or whose latest result is Re-Inspection (the "Pending" tab). Inspection columns are then `null` / the latest one. |
| `application_id` (or `loan_application_id`) | int | |
| `inspection_id` | int | |
| `fo_id`, `branch_id` | int | |
| `inspection_result_cd` | int | Group 38 |
| `from_date` / `to_date` | date | Inspection date range |
| `keyword` / `search` | string | Application no, member / group name |
| `page` / `per_page` | int | |

Design labels: Verified = 1 Positive, Mismatch = 2 Negative, Re-visit = 3 Re-Inspection, Pending = `pending_only=1`.

### List item

```json
{
  "inspection_id": 7, "loan_application_id": 13, "application_no": "LA-2026-00001", "application_date": "28/10/2026",
  "appl_amount": 38000, "cust_type_cd": 2, "cust_type": "Individual",
  "customer_id": 9046, "member_name": "Example Person", "group_name": null, "scheme_name": "test 1",
  "inspection_date": "28/10/2026", "fo_id": 2, "fo_code": "FO-002", "fo_name": "Example Person",
  "all_verified": true, "recommended_amount": 38000, "inspection_notes": "house + stock seen",
  "inspection_result_cd": 1, "inspection_result": "Positive",
  "latitude": 22.57, "longitude": 88.36,
  "photo_path": "loan/inspection/20261028080000_ab12cd34.jpg",
  "photo_url": "/api/LoanInspectionPhotoGet?inspection_id=7",
  "applicant_verified": true, "residence_verified": true, "income_verified": true, "business_verified": true, "doc_photo_verified": true,
  "appl_status_cd": 1, "appl_status": "Submitted", "stage": "approval",
  "branch_id": 2, "branch_name": "Salt Lake Branch",
  "created_by": 1, "created_by_name": "Example Person", "created_at": "28/10/2026 13:19:22"
}
```

---

## 2. LoanInspectionAdd / LoanInspectionEdit

`multipart/form-data` (or JSON when there is no photo).

| Field | Type | Add | Description |
|-------|------|-----|-------------|
| `loan_application_id` (or `application_id`) | int | Yes | Submitted / Resubmission application, not yet sanctioned |
| `customer_id` | int | No | Default the borrower; must be the borrower / joint applicant (individual) or a member on the application (group) |
| `inspection_date` | date | Yes | Not in the future, not before the application date |
| `schedule_visit_date` | date | No | Optional planned visit date (`>= application_date`) |
| `fo_id` | int | Yes | Active staff |
| `applicant_verified` / `residence_verified` / `income_verified` / `business_verified` / `doc_photo_verified` | bool | Positive requires all 5 `true` | Stored in `mst_loan_application_inspection` (`Residance_Verification`, `Busienss_Verification` DB spelling accepted as aliases too); `all_verified` is server-derived from all 5 checks |
| `recommended_amount` | decimal | No | > 0 and ≤ applied amount (this is the field officer's recommendation, used as the default in approval lists) |
| `inspection_notes` | string | No | |
| `inspection_result_cd` | int | Yes | `1` Positive (requires all 5 checks + uploaded `photo`), `2` Negative, `3` Re-Inspection |
| `latitude` / `longitude` | decimal | Yes when `FieldGPS=1` | GPS of the visit |
| `photo` | file | Yes on Positive | jpg / jpeg / png / webp, max 5 MB; stored on private `local` disk and served via `GET /api/LoanInspectionPhotoGet` (raw `photo_path` input is prohibited) |

```bash
curl -X POST "http://116.193.129.229:8080/api/LoanInspectionAdd" \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Accept: application/json" \
  -F loan_application_id=13 -F customer_id=9046 -F inspection_date=28/10/2026 -F fo_id=2 \
  -F all_verified=1 -F recommended_amount=38000 -F "inspection_notes=House and stock seen" \
  -F inspection_result_cd=1 -F latitude=22.5726 -F longitude=88.3639 -F photo=@visit.jpg
```

Edit: `inspection_id` + fields to change (others keep their values). Not allowed once the application is sanctioned.

### Success `201` / `200`

Message e.g. *Field verification saved (Positive)*; `data` = the list item.

---

## 3. LoanSanctionPreview — Key Fact Statement (nothing is saved)

```
GET /api/LoanSanctionPreview?application_id=13&sanctioned_amount=38000&interest_rate=18&loan_duration=12&repay_schedule_cd=3&moratorium_days=0&first_due_date=28/11/2026
```

| Query | Type | Required | Default |
|-------|------|----------|---------|
| `application_id` | int | Yes | |
| `sanctioned_amount` | decimal | No | Latest inspection's recommended amount, else applied amount (≤ applied amount) |
| `interest_rate` | decimal | No | Scheme slab rate for the amount, else scheme RoI (0–100) |
| `loan_duration` | int | No | Applied tenure (≤ slab max) |
| `repay_schedule_cd` | int | No | From the application's repayment duration (group 22: 1 Daily, 2 Weekly, 3 Monthly, 4 Balloon) |
| `moratorium_days` | int | No | 0 |
| `first_due_date` | date | No | One period after today + moratorium; must be after today |

### Success `200`

```json
{
  "success": true,
  "message": "Sanction preview generated",
  "data": {
    "application_id": 13,
    "sanctioned_amount": 38000,
    "interest_rate": 18,
    "intt_type_cd": 1, "intt_type": "Reducing", "interest_type": "Reducing",
    "repay_type_cd": 1, "repay_type": "EMI Based",
    "loan_duration": 12,
    "repay_schedule_cd": 3, "repay_schedule": "Monthly",
    "moratorium_days": 0,
    "installment_amount": 3483.84,
    "total_interest": 3806.08,
    "total_repayable": 41806.08,
    "first_due_date": "28/11/2026",
    "last_due_date": "28/10/2027",
    "total_deductions": 2561.21,
    "net_disbursal_amount": 35438.79,
    "app_interest_rate": 18,
    "repricing_changed": false,
    "sanction_ready": true,
    "sanction_blockers": [],
    "apr_percent": 31.66,
    "upfront_deductions": [
      { "charge_id": 3, "charge_name": "Stamp Duty", "deduct_during_cd": 2, "deduct_during": "Before Sanction Stage", "source": "scheme", "charge_amount": 7.6, "amount": 7.6, "tax_amount": 0.01, "waived_amount": 0, "net_amount": 7.61 },
      { "charge_id": 8, "charge_name": "test charge", "deduct_during_cd": 4, "deduct_during": "Before Disbursement Stage", "source": "scheme", "charge_amount": 2280, "amount": 2280, "tax_amount": 273.6, "waived_amount": 0, "net_amount": 2553.6 }
    ],
    "schedule_preview": [
      { "installment_no": 1, "due_date": "28/11/2026", "principal_due": 2913.84, "interest_due": 570, "total_due": 3483.84, "outs_principal": 35086.16 }
    ]
  }
}
```

- `upfront_deductions` includes pending application charges with `source: "application"` and later-stage charges projected at the full sanctioned amount. For new slab-based loans the projected rows use `source: "slab"` and include `member_id` and `slab_id`. For older loans later-stage rows retain `source: "scheme"`. Group amounts are allocated proportionally to requested principal, reconciled to the cent and validated against each member's effective slab. A positive allocation without a qualifying slab returns `422`.
- `net_disbursal_amount` = sanctioned amount − `total_deductions` (with stage totals `application_charges_total`, `sanction_charges_total`, `disbursement_charges_total`, `waived_charges_total`, `already_settled_charges_total`, and `charge_regime`).
- Schedule preview completeness flags: `schedule_installment_count`, `schedule_expected_count`, `schedule_complete`, `schedule_kind`, `schedule_frequency_basis`, `holiday_shift_policy`.
- `apr_percent` = annualised effective cost: the periodic rate that equates the net amount paid out with the installments, × periods per year (365 daily / 52 weekly / 12 monthly / `12 ÷ tenure` for single-row balloon bullet).
- EMI (reducing): equal installments, last installment absorbs rounding. Flat: interest on the full amount spread evenly. Balloon: interest per period, principal at the end.

---

## 4. LoanApprovalList

```
GET /api/LoanApprovalList
```

| Query | Type | Description |
|-------|------|-------------|
| `pending_only` | bool | `true`: applications **waiting for the committee** (latest inspection Positive, not sanctioned / rejected). Approval columns are `null`; `recommended_amount` is the latest inspection's. |
| `approval_status_cd` | int | Group 39 |
| `application_id` (or `loan_application_id`), `loan_approval_id` | int | |
| `branch_id` | int | |
| `from_date` / `to_date` | date | Approval date range |
| `keyword` / `search` | string | |
| `page` / `per_page` | int | |

### List item

```json
{
  "loan_approval_id": 5, "loan_application_id": 13, "application_no": "LA-2026-00001", "application_date": "28/10/2026",
  "cust_type_cd": 2, "cust_type": "Individual", "cust_id_primary": 9046, "member_name": "Example Person",
  "scheme_id": 9, "scheme_name": "test 1",
  "application_amount": 38000, "appl_tenure": 12, "recommended_amount": 38000,
  "sanctioned_amount": 38000, "interest_rate": 18, "loan_duration": 12,
  "repay_schedule_cd": 3, "repay_schedule": "Monthly", "moratorium_days": 0, "first_due_date": null,
  "approval_date": "28/10/2026 13:19:22", "approved_by": 1, "approver_name": "admin",
  "approval_status_cd": 1, "approval_status": "Approved", "remarks": "ok",
  "appl_status_cd": 2, "appl_status": "Apporved",
  "branch_id": 2, "branch_name": "Salt Lake Branch", "fo_id": 2, "fo_name": "Example Person",
  "loan_account_id": 9, "loan_account_no": "LN-2026-00005"
}
```

---

## 5. LoanApprovalAdd

```
POST /api/LoanApprovalAdd
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `loan_application_id` (or `application_id`) | int | Yes | Submitted / Resubmission application with a **Positive** field verification and no loan account |
| `approval_status_cd` | int | Yes | `1` Approved, `2` Rejected, `3` Revision |
| `sanctioned_amount`, `interest_rate`, `loan_duration`, `repay_schedule_cd`, `moratorium_days`, `first_due_date` | | No | Same rules / defaults as `LoanSanctionPreview` (only used when approving) |
| `remarks` | string | 2 / 3: Yes | Max 500 |

```json
{
  "loan_application_id": 13,
  "approval_status_cd": 1,
  "sanctioned_amount": 38000,
  "interest_rate": 18.00,
  "loan_duration": 12,
  "repay_schedule_cd": 3,
  "moratorium_days": 0,
  "first_due_date": "28/11/2026",
  "remarks": "Approved by committee"
}
```

On **Approved** in one transaction:
1. The approval is recorded, the application becomes Approved (2), and group members receive their sanctioned allocations. New slab-based approvals save the charge terms for stages 2–5, attach stage-2 and stage-3 charges, and return the saved `slab_charges[]` and `total_slab_charges` at full sanctioned principal. Each row includes `member_id`, `slab_id`, `charge_id`, `charge_name`, `deduct_during_cd`, `sanctioned_amount`, `charge_amount`, `tax_amount` and `net_amount`. Existing pending application charges are shown in preview and are separate from this subtotal.
2. Loan account opened through the existing `LoanAccount` logic (`loan_date` = today, `loan_amount` = sanctioned amount, `interest_rate`, `Ref_Account_No` from code series `loan_account` → `LN-2026-00005`).
3. Repayment schedule generated in `trans_loanac_schedule` (based on the sanctioned terms).

### Success `201`

```json
{
  "success": true,
  "message": "Loan sanctioned for 38,000.00",
  "data": {
    "loan_approval_id": 5, "loan_application_id": 13, "approval_status_cd": 1, "approval_status": "Approved",
    "sanctioned_amount": 38000, "interest_rate": 18, "loan_duration": 12, "...": "same as the list item (its loan_account_id / loan_account_no are null here; use loan_account below)",
    "loan_account": { "loan_account_id": 9, "loan_account_no": "LN-2026-00005", "loan_amount": 38000, "disbursed_amount": 0, "installment_amount": 3483.84, "next_due_date": "28/11/2026", "ln_status": "Active", "...": "LoanBookList item" },
    "schedule_summary": { "loan_account_id": 9, "installments": 12, "installment_amount": 3483.84, "final_due_date": "28/10/2027", "message": "Repayment schedule generated (12 installments)" }
  }
}
```

On Rejected / Revision, `loan_account` and `schedule_summary` are `null`.

---

- `LoanApprovalAdd` with `approval_status_cd = 1` enforces KYC/Re-KYC, Positive inspection with `all_verified = 1`, `project_required`, `is_guarantor_reqd`, `is_mortgage_reqd`, `is_savings_linked_cr` (Global 11/12), mandatory eligibility rules, and `ChkCibil = 1` (currently blocks sanction with explicit message because no CIBIL bureau table/integration exists in `priomicro_basundhara`).
- `sanction_ready` and `sanction_blockers[]` in `LoanSanctionPreview` report exact gate readiness before calling `LoanApprovalAdd`.

### Errors

| HTTP | When |
|------|------|
| `401` | Unauthorized |
| `404` | Application / inspection / field officer not found |
| `422` | Validation; application not Submitted / Resubmission or already sanctioned; inspection date in the future or before the application; customer not on the application; recommended amount above applied; approval without a Positive field verification; loan account already exists; remarks missing on reject / revision; sanctioned amount above applied; duration above slab max; rate outside 0–100; first due date not after today; invalid repay schedule |
