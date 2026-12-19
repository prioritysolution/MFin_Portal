# Loan purpose handover — 19 December 2026

`LoanPurposeList` provides the authenticated paginated catalogue. `project_required` is true, false or null (unknown); false does not prohibit an optional project. Add and full-replacement Edit require the documented name, category and boolean flags, and Edit may change `is_active`. Reads use loan-scheme or loan-application read permission; writes use loan-scheme create/edit permission.

The latest Basundhara handover states that application add/edit and quote validate supplied purpose IDs against the active catalogue. Purpose flags describe requirements, but application submission itself does not enforce completion of project or verification. Every saved project requires administrator feasibility approval before sanction; project presence is evaluated separately. Hosted authenticated behavior remains unverified.

On Basundhara, `LoanApplicationAdd`, `LoanApplicationEdit` and quote validate a supplied `purpose_id` against the active catalogue. Legacy group member rows use free-text `loan_purpose`; member-mode applications accept `purpose_id`. Purpose flags describe requirements, but application submission does not itself enforce project or verification completion. Hosted authenticated behavior remains unverified.
