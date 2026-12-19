# Loan application: scheme sections and KYC — backend developer notes

> Updated purpose handover: on Basundhara, application Add/Edit and quote validate supplied `purpose_id` against the active catalogue. Submission still does not itself enforce project or verification completion. Hosted authenticated behavior is unverified; the older statement below saying purpose validation is absent is superseded.

> Latest purpose-master handover: `project_required` is true, false or null. Basundhara validates supplied purpose IDs, while submission does not itself enforce project or verification completion. Every saved project requires administrator feasibility approval before sanction; project presence is evaluated separately. The updated flags and approval workflow require the updated Laravel deployment. Hosted authenticated verification remains outstanding.

These notes compare the supplied contracts with the frontend and the reported screen. The hosted Laravel response, tenant settings and specific borrower's records have not been inspected. Do not change a borrower's KYC or bypass eligibility to resolve a UI warning.

## 1. Scheme-dependent sections

The documented `LoanSchemeList` fields `is_guarantor_reqd` and `is_mortgage_reqd` describe whether those records are required for approval. `LoanPurposeList.project_required` describes the project requirement. A false value means **not required**; the contracts do not say it prohibits an optional record. The frontend now labels known requirements and keeps optional sections accessible, including existing or queued records. Missing requirement fields are not presented as an explicit optional decision.

If the business wants sections actually disabled for particular schemes, please specify and implement an authoritative application-stage section policy. For each section (charges, guarantors, mortgages, projects, deposit liens and household), return explicit applicability/editability and requirement information, the stage at which it is mandatory, and any restriction reason. Define precedence across scheme, selected purpose, individual/group and member mode, settings, existing records, permissions and application status. Provide exact field names, types, sample responses and errors; do not overload the existing `*_reqd` flags. Enforce the same policy on every child add/edit/status endpoint and on approval. Clarify what happens to already saved or queued data when scheme or purpose changes: the portal must not silently delete it.

Also verify the scheme and purpose list endpoints return the documented flags for every applicable record, including explicit false values. Missing, null or unrecognized flags must remain distinguishable from false. For deposit liens, `is_savings_linked_cr` is not documented as a rule that disables all lien operations. Application-stage charges are created by the server and their quote/collection/reconciliation remain separate.

## 2. Borrower KYC discrepancy

The screenshot shows an active member and an eligibility warning. A registration-document count and loan eligibility may differ because the loan check requires an active, verified, unexpired KYC document. The updated Basundhara contract temporarily suspends the Re-KYC age limit for loans; setting 10 remains unchanged and may apply elsewhere. The screenshot does not establish the cause for that borrower.

For an authorized support investigation, compare the selected member's `member_id` across the member registration/KYC and authenticated `LoanBorrowerLookup` responses. Inspect document activity, verification and expiration, and the deployed lookup rules and branch scope. Compare a lookup with `eligible_only=0` and `eligible_only=1`, then verify the create validation returns the same decision. Share only sanitized request parameters, HTTP status, response fields and server logs; do not send tokens, personal details or document images.

If the current response does not explain the block, please document an authoritative per-borrower reason contract that distinguishes missing, unverified, expired, re-KYC due, pending application, overdue, and lookup unavailable, with the relevant dates and safe user-facing messages. A KYC count alone must not be treated as proof of eligibility. Confirm whether the lookup returns `kyc_verified` as a JSON boolean and whether missing financial/KYC fields can occur.

## 3. Release and recovery

The latest handover marks production integration incomplete. Verify hosted authenticated reference-data loading, quote, create, list/detail read-back, permission and wrong-branch errors, group modes and rollback before release. Confirm configured child requirements are enforced at the documented stage and that quote charges agree with saved pending charges without duplicate collection.

Individual and legacy group creation do not have request-ID outcome recovery. Please supply an idempotency key and authorized outcome lookup, including conflicting replay and atomic rollback behavior. The current frontend warning/temporary lock is not a production release gate or durable idempotency. Deposit-lien uncertainty similarly requires scoped read-back and operator reconciliation. Do not enable production until the required hosted checks pass.
