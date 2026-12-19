# Loan application API — Basundhara

**Release status: incomplete.** Individual create, edit, list, details, status and quote were exercised against an isolated MariaDB fixture. The list, add/edit and group-finalize procedures were deployed to the Basundhara development tenant and their definitions verified. The hosted authenticated Laravel and frontend flows have not been verified. The bulk-member foreign-key correction is applied to Basundhara. Do not enable production integration until deployment and the remaining checks are complete.

Requests use `Authorization: Bearer {token}`, `Accept: application/json` and JSON request bodies. Existing middleware accepts dates as `DD/MM/YYYY` and converts them to the database format. API responses use the standard `success`, `message` and `data` envelope; validation errors include `errors`. List responses also include `meta`.

## Reference endpoints

| Method and endpoint | Purpose | Details |
| --- | --- | --- |
| `GET /api/LoanBorrowerLookup` | Borrower and group lookup | Existing permission and branch rules apply. |
| `GET /api/LoanSchemeList` | Loan schemes | [LoanScheme.md](LoanScheme.md) |
| `GET /api/LoanSchemeSlabList` | Amount and tenure slabs | [LoanSchemeSlab.md](LoanSchemeSlab.md) |
| `GET /api/LoanSchemeChargesList` | Scheme and slab charges | [LoanSchemeCharges.md](LoanSchemeCharges.md) |
| `GET /api/LoanEligibilityParameterList` | Configured eligibility rules | [LoanEligibilityParameter.md](LoanEligibilityParameter.md) |
| `GET /api/LoanPurposeList` | Purpose catalogue | [LoanPurpose.md](LoanPurpose.md) |

Read access to `/los/applications` also permits the scheme-slab, slab-charge and eligibility-parameter list endpoints; it does not grant setup-write permissions.

## Create and edit

`POST /api/LoanApplicationAdd` creates a submitted application. `POST /api/LoanApplicationEdit` requires `application_id`; omitted fields retain their existing values. Only submitted or resubmission applications without an opened loan account may be edited. A branch user is limited to their own branch.

```json
{
  "application_date": "19/12/2026",
  "cust_type_cd": 2,
  "cust_id_primary": 2,
  "scheme_id": 1,
  "purpose_id": 1,
  "appl_amount": 9000,
  "appl_tenure": 30,
  "repay_duration_cd": 2,
  "prev_outs_amt": 75.50
}
```

| Field | Validation |
| --- | --- |
| `application_date` | Optional; defaults to the current date in Asia/Kolkata. Cannot be future dated; financial-year and backdating settings apply. |
| `cust_type_cd`, `cust_id_primary` | Required: `1` group or `2` individual, and a positive customer ID. The customer must be active and belong to the selected branch. |
| `cust_id_joint1`, `cust_id_joint2` | Optional active, distinct member IDs; unavailable for group applicants. |
| `scheme_id`, `purpose_id` | Active scheme required; purpose is optional but must be active if supplied. |
| `appl_amount` | Required, positive, at most two decimals and `9999999999.99`; must match the applicable scheme slab. |
| `appl_tenure` | Required integer `1..600`, additionally limited by the selected slab. |
| `repay_duration_cd` | Required option code matching the configured scheme schedule. |
| `prev_outs_amt` | Optional nonnegative decimal, at most two decimals and `9999999999.99`. |
| `beneficiary_name`, `bank_account_no`, `ifsc_code`, `sb_account_id` | Optional stored fields. IFSC must be four letters, `0`, then six alphanumeric characters; a supplied savings account must belong to the borrower and be open, active and approved. |
| `fo_id`, `branch_id` | Optional positive IDs; supplied field officer must be active in the branch. Branch authorization applies. |
| `remarks` | Optional string, up to 500 characters. |
| `payment_mode_cd`, `bank_name`, `prev_account_id`, `pay_mode_cd`, `adjustment_ref` | Prohibited: the application table has no corresponding storage. Payment mode is handled at disbursement. |

Individual submission can also include optional `guarantors` and `mortgages` arrays and one `project` object in the same `POST /api/LoanApplicationAdd`. The existing application, charge, household and child procedures run in one tenant transaction: a child validation or save failure rolls back the application and all its children. Successful responses include the saved children in the application detail. Each guarantor or mortgage array accepts at most 20 records; duplicate guarantor IDs and unsupported child keys return `422`. Child fields follow the individual child endpoint rules below, except consent documents are uploaded separately after creation. Group applications cannot send these nested fields.

```json
{
  "cust_type_cd": 2,
  "cust_id_primary": 5,
  "scheme_id": 1,
  "appl_amount": "9000.00",
  "appl_tenure": 30,
  "repay_duration_cd": 2,
  "household": {"family_member": 3, "earning_member": 1, "monthly_income": "20000.00"},
  "guarantors": [{"guarantor_id": 6, "guarantee_amount": "1000.00"}],
  "mortgages": [{"collateral_type_cd": 1, "mortgage_description": "Equipment", "market_value": "1000.00"}],
  "project": {"project_name": "Dairy", "total_project_cost": "10000.00", "proposed_loan_amount": "9000.00", "expected_monthly_revenue": "12000.00", "expected_monthly_expenditure": "5000.00"}
}
```

Deposit liens are separate balance-affecting operations and must be created after the application exists. Charge collection, individual request-ID recovery and durable server-side drafts are not supplied by this atomic submission. After an uncertain response, reconcile the application before retrying; do not automatically submit again. The existing `/los/applications` create permission and branch authorization cover submitted borrower and guarantor IDs.

An individual can optionally submit `household` with `family_member`, `earning_member`, `monthly_income`, `agri_income`, `business_income`, `other_income`, `monthly_expenses`, `existing_loan_emi`, and `proposed_loan_emi`. Counts are integers from 0 to 127, and earning members cannot exceed family members. Monetary fields are nonnegative decimals up to `999999.99` with at most two decimal places. On edit, omit `household` to retain it, pass an object to update, or `null` to clear it. Unsupported keys return `422`.

The server checks KYC, duplicate pending applications, scheme terms and configured mandatory eligibility rules. For Basundhara loans, the Re-KYC age limit (global setting 10) is temporarily suspended; a verified, active, unexpired KYC document is still required. It creates application-stage charge records when applicable, without opening an account, sanctioning, disbursing or persisting a final schedule. Calculated draft interest and installment values are not stored in the new application table. Use `LoanApplicationQuote` for an indicative calculation.

A synthetic isolated test returned HTTP `201`. The following is an excerpt of that response; the actual `data` object contains additional application and child fields:

```json
{
  "success": true,
  "message": "Loan application submitted successfully",
  "data": {
    "application_id": 907,
    "application_no": "TESTLA-00001",
    "cust_type_cd": 2,
    "cust_id_primary": 1,
    "scheme_id": 1,
    "appl_amount": 10000,
    "appl_tenure": 30,
    "repay_duration_cd": 2,
    "appl_status_cd": 1,
    "branch_id": 1
  }
}
```

A request containing `payment_mode_cd` returned `422` with a field validation error. IDs and codes in real responses are assigned by the server.

## List and detail

- `GET /api/LoanApplicationList`: optional `application_id`, `keyword`, `stage`, `scheme_id`, `purpose_id`, `branch_id`, `cust_type_cd`, `appl_status_cd`, `fo_id`, `member_id`, `group_id`, `from_date`, `to_date`, `page`, `per_page`. Default page size is 50, maximum 200.
- `GET /api/LoanApplicationGet?application_id={id}`: application with household, charges, guarantors, mortgages, project, deposit freezes, members and inspections. Approval history is outside this application-stage response.
- `GET /api/LoanApplicationBatchGet?request_id={uuid}` or `?batch_id={id}`: recover a group-member batch.

A branch user cannot request another branch. Bank account numbers are masked for list responses and for detail callers without admin/head-office access. Never submit the masked value in an edit.

The list candidate returns loan-account financial fields only where a loan account exists; they are not locked application-stage quotes. It returns both `prev_outsamt` (legacy spelling) and `prev_outs_amt` from `PrevLn_OutsAmt`. Application payment mode and bank name are not returned. Approval history and downstream account workflows require separate schema alignment.

## Quote and eligibility

The portal should issue a fresh quote after the member, scheme, amount, tenure or duration changes and surface the quote API's validation message if it fails. If no quote request appears in the browser Network tab, check that the required form fields are populated and that the portal invokes its BFF quote route; a Laravel error cannot be diagnosed without a request reaching Laravel.

`POST /api/LoanApplicationQuote` accepts `scheme_id`, optional `application_date`, `appl_amount`, `appl_tenure`, `repay_duration_cd`, optional `purpose_id` and optional `member_id`. It applies existing scheme, slab, charge and schedule calculation routines, returning indicative fees and `schedule_preview`. The calculation does not persist a loan schedule. `GET /api/LoanEligibilityCheck?application_id={id}` evaluates configured rules for a saved application; mandatory rules that cannot be evaluated are not treated as passing.

## Application child endpoints

Existing application child routes use `application_id` for their list/add operations and the record ID for edit or status operations. They require the matching `/los/applications` menu permission and authenticated branch access. In an isolated fixture, the child lists and charge, guarantor, mortgage, project and freeze add/edit paths were exercised; charge cancellation and guarantor, mortgage and freeze release were also exercised. Hosted and comprehensive negative-path checks remain outstanding.

| Resource | GET | POST operations |
| --- | --- | --- |
| Charges | `LoanApplicationChargeList` | `LoanApplicationChargeAdd`, `LoanApplicationChargeEdit`, `LoanApplicationChargeStatus` |
| Guarantors | `LoanApplicationGuarantorList` | `LoanApplicationGuarantorAdd`, `LoanApplicationGuarantorEdit`, `LoanApplicationGuarantorStatus` |
| Mortgages | `LoanApplicationMortgageList` | `LoanApplicationMortgageAdd`, `LoanApplicationMortgageEdit`, `LoanApplicationMortgageStatus` |
| Project | `LoanApplicationProjectList` | `LoanApplicationProjectAdd`, `LoanApplicationProjectEdit` |
| Deposit freeze | `LoanApplicationDepositFreezeList` | `LoanApplicationDepositFreezeAdd`, `LoanApplicationDepositFreezeEdit`, `LoanApplicationDepositFreezeStatus` |

The following examples describe the existing application-stage APIs. First create the application and use its returned `application_id`; records queued only in the browser are not yet persisted. Each list accepts `application_id` or its child ID, and writes require the appropriate authenticated permission and branch scope.

`POST /api/LoanApplicationGuarantorAdd`:

```json
{"application_id": 101, "guarantor_id": 202, "relationship_with_borrower": "Relative", "guarantee_amount": 5000}
```

For guarantors, `guarantor_id` is required; relationship is at most 50 characters, guarantee amount is a nonnegative decimal with at most two places, and consent date and document are optional. The API accepts `consent_document` as a PDF/JPG/PNG upload up to 5 MB or `consent_document_path` up to 100 characters. Use `loan_guarantor_id` for edit or status; status releases the guarantee.

`POST /api/LoanApplicationMortgageAdd`:

```json
{"application_id": 101, "collateral_type_cd": 1, "mortgage_description": "Equipment", "ownership_type_cd": 1, "market_value": 15000}
```

For a mortgage, collateral type and description are required; market value is an optional nonnegative two-decimal amount. Edit uses `mortgage_id`; release requires `mortgage_id` and `release_reason`. Dates use the API's documented date conversion.

`POST /api/LoanApplicationProjectAdd`:

```json
{"application_id": 101, "project_name": "Dairy", "business_activity": "Milk production", "total_project_cost": 20000, "applicant_contribution": 5000, "proposed_loan_amount": 15000}
```

Project name is required. Category, business activity, address, coordinates, start date, existing-project flag, project cost, contribution, other funding, proposed loan and existing monthly income are supported. Supply `expected_monthly_revenue` and `expected_monthly_expenditure` together as nonnegative amounts with at most two decimals, maximum `9999999999.99`. The database calculates `expected_monthly_net_income` as revenue minus expenditure; a loss returns a negative net. If both are omitted, the existing `expected_monthly_net_income` input remains available for legacy clients. On edit, omitted fields retain their values; clear the revenue and expenditure together using explicit nulls. Saving any project change clears its feasibility approval. Project creation is serialized per application to prevent duplicates.

An administrator must approve every saved project before sanction. Call `POST /api/LoanApplicationProjectApprove` with `{"project_id":101,"remarks":"Feasibility reviewed"}`. The caller needs an active administrator role and `/los/applications` edit permission; the actor comes from the authenticated session, not the body. Remarks are required, up to 500 characters. The project response includes `feasibility_approved_by`, `feasibility_approved_at` and `feasibility_approval_remarks`; null approval means pending. A successful approval is audit-recorded transactionally. The sanction procedure blocks an application with an unapproved saved project. Project-required purpose rules remain separate. Application creation itself does not require approval.

The feasibility blocker and preview were tested on an isolated fixture. The existing sanction-save routine still references `mst_loan_application_approval.Application_Amount`, which is absent from the supplied and current Basundhara schema. A successful sanction after feasibility approval is therefore not verified and requires separate sanction-schema alignment before production use. No sanction or disbursement was performed as part of this project change.

These additional project fields and approval endpoint apply to the updated Basundhara release. Direct callers of `USP_LOAN_APPL_PROJECT_ADD_EDIT` must supply the original 18 arguments followed by nullable monthly revenue and expenditure. The list procedure retains its two arguments and appends the new columns.

`POST /api/LoanApplicationChargeAdd`:

```json
{"application_id": 101, "charge_id": 1}
```

A charge add may include `charge_amount`, `tax_amount`, `waived_amount` and `waiver_reason`; supplied amounts must be nonnegative with at most two decimal places. A waiver requires a reason and cannot exceed the total. Application-stage scheme charges may already be attached on creation, so list them first. Charge add records a pending charge; it does not collect money or post a voucher. There is currently no separate application-charge collection endpoint.

**Loan cycle and duration:** the backend calculates the cycle during application save. The scheme list exposes `default_repay_duration_cd` for the form; send it as `repay_duration_cd` for quote and submission. Both APIs currently require the duration explicitly. Keep tenure and duration as separate API fields even if the UI combines them.

**Tracking and assessment:** `LoanApplicationTimeline` assembles events from existing records and application status; the frontend should not infer unsupported milestones. `LoanEligibilityCheck` returns the available income, existing obligation, proposed installment and FOIR data; its internal score is currently unavailable. It is not a bureau report. `LoanCreditAssessmentAdd` records a recommendation and does not override mandatory rules.

Prefix each endpoint name with `/api/`. `GET /api/LoanApplicationTimeline` and `GET /api/LoanCreditAssessmentList` accept `application_id`; `POST /api/LoanCreditAssessmentAdd` records an assessment. Credit-assessment add/list and timeline read were exercised in the isolated fixture; their negative paths were not exhaustively tested.

## Group applications and status

`POST /api/LoanApplicationBulkAdd` requires `/los/applications` create permission. The caller's branch is enforced. Both modes use `group_id`, `scheme_id`, `appl_tenure`, `repay_duration_cd` and a nonempty `members` array with unique `customer_id` and positive two-decimal `requested_amount`. The server validates group membership, dates, slab, scheme and eligibility. Branch users are restricted to their branch. `application_date`, `purpose_id`, `fo_id`, `branch_id` and `remarks` are optional header fields.

### Legacy group mode

Omit `member_terms_mode` or send `"legacy"` to create **one group application** with member detail rows. Members may also include `loan_purpose` (up to 100 characters), `monthly_income`, `monthly_expense` and `existing_loan_obligation` (nonnegative values up to `99999999.99`). Each member uses the application header's tenure, duration and scheme. Header `household` and per-member household and term overrides are prohibited. A nonempty `request_id` is rejected; this mode does not have request-ID replay.

```json
{
  "member_terms_mode": "legacy",
  "group_id": 1,
  "scheme_id": 1,
  "appl_tenure": 30,
  "repay_duration_cd": 2,
  "members": [
    {"customer_id": 1, "requested_amount": 4000},
    {"customer_id": 2, "requested_amount": 5000}
  ]
}
```

An isolated test returned `201`. The following is an excerpt; the actual `data` object includes additional fields:

```json
{
  "success": true,
  "message": "Loan application submitted successfully",
  "data": {
    "application_id": 968,
    "application_no": "TESTLA-00062",
    "cust_type_cd": 1,
    "cust_id_primary": 1,
    "appl_amount": 9000,
    "total_amount": 9000,
    "member_count": 2,
    "appl_status_cd": 1,
    "members": [
      {"customer_id": 1, "requested_amount": 4000},
      {"customer_id": 2, "requested_amount": 5000}
    ]
  }
}
```

### Member mode

With `member_terms_mode: "member"`, the server creates one individual application per member under a batch. A UUID `request_id` is required. Each member can override `purpose_id`, `appl_tenure`, `repay_duration_cd` and `remarks`, and can provide `beneficiary_name`, `bank_account_no`, `ifsc_code`, `sb_account_id`, `prev_outs_amt` and an individual `household` object. Omitted member purpose, tenure, duration and remarks fall back to the header. Header `beneficiary_name`, `bank_account_no`, `ifsc_code`, `sb_account_id`, `prev_outs_amt` and `household` are prohibited: provide these separately on the relevant member. Member `loan_purpose`, `monthly_income`, `monthly_expense` and `existing_loan_obligation` are prohibited; use `purpose_id` and `household` instead.

```json
{
  "member_terms_mode": "member",
  "request_id": "a980b151-805d-4ac4-8b53-d9ab3d055a04",
  "group_id": 1,
  "scheme_id": 1,
  "appl_tenure": 30,
  "repay_duration_cd": 2,
  "members": [
    {"customer_id": 1, "requested_amount": 4000},
    {"customer_id": 2, "requested_amount": 5000, "prev_outs_amt": 75.50,
     "household": {"family_member": 3, "earning_member": 1, "monthly_income": 30000}}
  ]
}
```

An isolated fresh create returned HTTP `201` with this envelope; application objects are abbreviated:

```json
{
  "success": true,
  "message": "Group member loan applications created successfully",
  "data": {
    "batch_id": 20,
    "request_id": "a980b151-805d-4ac4-8b53-d9ab3d055a04",
    "replayed": false,
    "total_amount": 9000,
    "applications": [
      {"application_id": 969, "cust_type_cd": 2, "cust_id_primary": 1},
      {"application_id": 970, "cust_type_cd": 2, "cust_id_primary": 2}
    ]
  }
}
```

The two application IDs above illustrate the response shape; actual IDs are assigned by the server. An identical retry returns HTTP `200`, `replayed: true`, the same `batch_id` and `applications` in the batch-recovery shape; `total_amount` is not guaranteed on replay. The same `request_id` with a different canonical payload returns `409`. Recover using `GET /api/LoanApplicationBatchGet?request_id={uuid}`; the same branch scope applies. A failed member save rolls back the batch and earlier member applications.

### Payment and edit semantics

In both modes, nonempty `payment_mode_cd`, `bank_name` and `prev_account_id` are prohibited at the header and member level. Validation returns `422` when reached; authorization can return `403` first for a referenced record outside the caller’s scope. `pay_mode_cd` is also prohibited. Empty or null values satisfy Laravel's `prohibited` rule; omit them. In legacy mode, `beneficiary_name`, `bank_account_no`, `ifsc_code`, `sb_account_id` and `prev_outs_amt` are accepted only on the header, not on members. In member mode those fields are accepted on each member, not the header. These rules prevent an accepted value from being silently discarded. `center_id` is accepted by the current bulk validator but is not persisted or used; omit it.

If `application_date` is omitted in member mode, the server supplies the current date in Asia/Kolkata before hashing; retry with the original explicit date to avoid a different payload after the date changes.

On `LoanApplicationEdit`, omitting `prev_outs_amt` preserves the stored value, while `"prev_outs_amt": null` clears it. Both paths were verified on isolated MariaDB. These updated bulk validation rules are present in the Laravel checkout; hosted Laravel and the portal/BFF have not been verified.

`POST /api/LoanApplicationStatus` accepts `application_id`, `appl_status_cd` and optional `remarks`. The existing transitions use `1` submitted, `3` rejected and `4` resubmission. Remarks are required for rejection or resubmission. The operation is status-based; it does not hard-delete applications. Status `2` is reserved for the separate approval workflow.

In an isolated fixture, a ₹10,000 quote with a 2% application-stage slab charge and 10% charge tax returned charge ₹200, tax ₹20, application-stage total ₹220 and estimated net ₹9,780. A separately saved application recorded the same ₹200/₹20/₹220 pending charge. This is one test case, not verification of every fee stage, payment state or multi-tranche deduction. The estimate is not a receipt or proof of collection.

## Deposit liens and unresolved recovery

The current application controller requires `/los/applications` read permission for `LoanApplicationDepositFreezeList`, create for Add, and edit for Edit/Status; authenticated branch and resource scope are checked by the API authorization layer. List requires `application_id` or `freeze_id`; `deposit_account_id` alone is not sufficient. Full freeze (`freeze_type_cd: 1`) holds the complete available balance even though Add still validates a positive `freeze_amount`; partial freeze (`2`) holds the requested amount. Pending freezes reduce savings `Available_Balance` within the transaction. A repeated active freeze for the same application and deposit is rejected; there is no request-ID idempotency. If the Add outcome is uncertain, use the scoped list and reconcile before retrying.

The current release endpoint accepts `force: true`; the existing routine permits it to bypass the active-loan release restriction. The frontend should not send `force` unless an authorized operational workflow explicitly requires it. These semantics are based on current code, and have not been verified through the hosted portal.

Individual creation, legacy group creation and lien writes do not currently provide authenticated request-ID outcome recovery. They must not be retried automatically after an uncertain result. Disbursement, hosted BFF behavior, full multi-tranche fee reconciliation, cross-user lien concurrency and a durable server-side draft lifecycle remain unverified or outside the implemented application contract.

## Deployment dependencies

The maintained definitions are in `database/procedures/priomicro_basundhara_loan_application.sql`. Deploy only reviewed affected routine definitions; do not execute the whole file blindly. The candidate legacy-group foreign-key DDL is [2026_12_19_loan_application_bulk_fk.sql](../database/migrations/2026_12_19_loan_application_bulk_fk.sql). The correction passed isolated tests and was applied and verified on Basundhara after confirming the bulk table was empty. It is not intended to be rerun without checking the current constraint. The list, add/edit and group-finalize definitions are deployed to the Basundhara development tenant; other routines remain unchanged. Existing historical loan records have not been migrated or modified.

On Basundhara, `USP_LOAN_APPLICATION_LIST` now takes 15 arguments: the original 14 followed by nullable `p_purpose_id`. Laravel sends the original 14 arguments to other tenants; a purpose filter there returns a validation error until their routine is updated. Direct Basundhara procedure callers must supply the new trailing argument, using SQL `NULL` for no filter.

To prepare an executable routine script from the maintained source, first inspect `SHOW CREATE PROCEDURE` and the definer/grants for each affected routine, and save their current definitions securely. Set the reviewed, existing account components in `LOAN_DEFINER_USER` and `LOAN_DEFINER_HOST`; the extractor uses the verified Basundhara SQL modes and `utf8mb4_unicode_ci` connection collation. For another environment, compare these settings before use.

```bash
umask 077
python3 database/migrations/2026_12_19_extract_loan_application_routines.py \
  --definer-user "$LOAN_DEFINER_USER" --definer-host "$LOAN_DEFINER_HOST" \
  > /tmp/loan_application_step1.sql
# After reviewing the file, confirming the target and arranging a recovery backup:
mariadb --defaults-extra-file=/secure/mysql-admin.cnf --database=priomicro_basundhara < /tmp/loan_application_step1.sql
```

Routine DDL commits implicitly. If an application of the generated script fails, restore affected definitions individually from the verified backups and check `SHOW CREATE PROCEDURE`; do not assume a transaction can roll back the drops. Review the bulk FK separately: its `ALTER TABLE` also commits implicitly and must not be rerun without checking the existing constraint and child references.

The optional atomic individual-submission check `tests/Integration/IndividualLoanAtomicMariaDbSmoke.php` uses the same isolated fixture and `LOAN_STEP1_SOCKET`. It requires eligible synthetic borrower 2, guarantor 1, no existing pending application for borrower 2, an active test scheme and collateral option. It creates a synthetic application; run it only on a disposable fixture. It verifies persisted guarantor, mortgage and project records and parent rollback on a child failure.

The committed smoke test `tests/Integration/LoanApplicationMariaDbSmoke.php` requires an independently prepared synthetic fixture with the current tenant schema and routines, test organization/users/members, scheme, slab and purpose, and the `/los/applications` read/create/edit grants. It refuses servers without a `/tmp` datadir, a `/tmp` socket and `--skip-networking`. It inserts test applications and must only be used with a disposable fixture:

```bash
LOAN_STEP1_SOCKET=/tmp/YOUR_DISPOSABLE_SERVER/mysql.sock php tests/Integration/LoanApplicationMariaDbSmoke.php
```

The application and quote retain the existing calculated-interest limit of `999999.99`. The smoke test covers individual and group creation, validation, replay and rollback; concurrency and detailed child-record cases also require the isolated checks listed in the implementation report. It does not verify a deployed frontend or downstream loan lifecycle.
