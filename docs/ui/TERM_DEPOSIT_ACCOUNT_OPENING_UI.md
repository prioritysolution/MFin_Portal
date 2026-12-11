# Term deposit account opening

The term-deposit creation page uses the same compact header, section navigator, responsive 8/4 form layout, customer and holder controls, status cards, signatory treatment, checklist, review and action footer as savings creation. On smaller screens the form, financial projection and collapsible summary stack. Editing and dialog layouts continue to use their existing presentation.

`TermMaturityProjection` displays the current backend quote for expected total contribution, rate, interest, maturity, payout details and the existing payout schedule. It distinguishes loading, unavailable and failed calculations; retry uses the existing quote hook. It does not calculate financial values. The lifecycle preview uses the quote's valid start and maturity dates and does not imply elapsed progress. The existing form shows indicative slab rates, first-deposit collection and conditional funding controls. The full review and checklist derive from current form state and existing validation. Application dates use the same DD/MM/YYYY display as the date input.

No API calls, quote invalidation, funding eligibility, payment, nominee, signatory, tax or submission rules were changed. The collection amount remains the entered first deposit or instalment; the projection's expected contribution comes from the quote. All four supported message catalogs include the new labels.

Modified files: `DepositAccountForm.tsx`, `DepositAccountOpenPage.tsx`, `DepositAccountBasicSteps.tsx`, `DepositAccountTermDetails.tsx`, `SavingsOpeningOverview.tsx`, `TermMaturityProjection.tsx`, and the four locale catalogs.

Verification: TypeScript, targeted ESLint and the Phase 03 financial and payload characterization suite passed. The characterization suite includes term validation, instalments, holder eligibility and create/edit payloads. No financial writes were performed. Browser access was unavailable in this session, so viewport and dark-mode checks, before/after screenshots, keyboard checks and interactive funding and quote flows remain unverified. The UI/UX skill lookup could not run because Python and the Windows Python launcher were unavailable.
