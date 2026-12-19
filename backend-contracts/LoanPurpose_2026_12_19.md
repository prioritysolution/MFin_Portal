# Loan purpose handover — 19 December 2026

`LoanPurposeList` provides the authenticated paginated catalogue. `project_required` is true, false or null (unknown); false does not prohibit an optional project. Add and full-replacement Edit require the documented name, category and boolean flags, and Edit may change `is_active`. Reads use loan-scheme or loan-application read permission; writes use loan-scheme create/edit permission.

On Basundhara, `LoanApplicationAdd`, `LoanApplicationEdit` and quote validate a supplied `purpose_id` against the active catalogue. Legacy group member rows use free-text `loan_purpose`; member-mode applications accept `purpose_id`. Purpose flags describe requirements, but application submission does not itself enforce project or verification completion. Hosted authenticated behavior remains unverified.
