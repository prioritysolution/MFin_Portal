# Savings account opening workspace

The savings creation page uses a compact header, a four-stage section navigator, an eight-column form and a four-column live summary on wide screens. Below the wide breakpoint, the summary becomes a collapsible panel. The action bar remains within the form's existing scroll container. FD creation, account editing and dialog workflows retain their existing layouts.

The existing product, customer, holder, savings, application, nominee and signatory components continue to manage the form. The customer lookup, conditional holder selection, scheme data, option lists and BFF submission are reused. The checklist calls the same step-validation logic used on submission; the full review uses the existing summary data. The stage links navigate to the existing sections without changing form state. No financial calculations or payload rules were changed.

The savings workspace uses violet for the scheme rate, cyan for the minimum balance, emerald for the opening amount and allowed withdrawals, and amber for pending information and missing signatories. The scheme values and customer information come from existing responses. Summary values are updated from the form state.

Modified files: `DepositAccountForm.tsx`, `DepositAccountOpenPage.tsx`, `DepositAccountBasicSteps.tsx`, `DepositAccountSavingsStep.tsx`, `DepositAccountSignatoryStep.tsx`, `SavingsOpeningOverview.tsx`, and the four locale message files.

Verification: the Phase 03 financial and payload characterization suite passed, as did TypeScript. Targeted ESLint passed for the form and new overview before the signatory file was included; the final lint run reported three existing React effect errors in `DepositAccountSignatoryStep.tsx` (lines 56, 61 and 306). No production transaction was submitted. Browser access was unavailable, so responsive widths, dark mode, keyboard interaction, screenshots and live customer flows still require visual verification. The UI/UX skill lookup could not run because Python and the Windows Python launcher were unavailable.
