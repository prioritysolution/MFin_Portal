# Loan slab charge deployment

The Loan Interest Chart uses the slab assignment contract. The frontend BFF denies slab charge reads and writes unless the server environment sets `LOAN_SLAB_CHARGES_DEPLOYED=true`.

Enable the flag only after the tenant schema, assignment data copy, procedures, endpoints and Loan Interest Chart read/edit permissions have been deployed and verified against the selected backend. Restart the Next.js server after changing its environment. The assignment endpoints reuse names from the incompatible scheme-level contract, so enabling the flag early can affect legacy assignments.

The supplied backend handoff reports deployment to `priomicro_basundhara` on 30 November 2026 and synthetic loan workflow checks. This frontend has not independently verified the configured Laravel backend or authenticated end-to-end workflows. Existing loans retain the scheme-charge policy; new-loan charges and totals must be taken from backend responses.

The supplied backend handoff reports that the slab pricing migration and updated routines were deployed and read-verified on `priomicro_basundhara` on 1 December 2026. Both `LOAN_SLAB_CHARGES_DEPLOYED` and `LOAN_SLAB_CHARGE_TERMS_DEPLOYED` must be enabled to submit slab-specific pricing. This report and live frontend writes have not been independently verified here. Existing assignments without slab terms continue to show catalog defaults until explicitly saved.
