# Loan disbursement contract notes

The portal uses the authenticated disbursement list, preview, add and checker endpoints through the existing LMS BFF. Only the server-calculated disbursement-stage charges and other deduction reduce the current payout; previously paid application and sanction fees are displayed separately. Member and slab charge rows remain separate even when their charge IDs match.

The operator must review a changed preview before submitting. An uncertain add or checker response requires history review before another action. A missing history row does not establish that a request failed; rejected entries may require audit review. The backend remains responsible for maker-checker authorization, branch scope, fee recalculation, account eligibility and transactional posting.

The supplied slab-charge handover reports deployment on Basundhara. The portal's existing slab pricing editor requires both `LOAN_SLAB_CHARGES_DEPLOYED=true` and `LOAN_SLAB_CHARGE_TERMS_DEPLOYED=true` on the Next.js server; enable them only against the matching deployed Laravel release. The supplied deployment status was not independently verified in this workspace.
