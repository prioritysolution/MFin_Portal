# MFIN Portal Loan Application Implementation Status

## 19 December 2026 contract update

The latest purpose and sanction contracts supersede earlier feasibility requirements in this historical report: a saved project satisfies a required purpose, while administrator feasibility review is optional. A positive latest inspection with all five checks remains required for every purpose.

The updated project contract supports paired expected monthly revenue and expenditure, with server-calculated net income, and administrator feasibility approval. The portal sends and clears the pair together, displays the reported approval state and offers the authenticated approval action with read-back. The Laravel handover identifies a separate sanction-save schema mismatch; a successful sanction is not verified.

The latest individual-create contract permits queued guarantors, mortgages and a project in the same atomic request. The workspace validates and sends those children on individual creation, reads them back, and does not repeat their child mutations. Consent documents and deposit liens remain separate. A failed or mismatched read-back blocks further saving until reconciliation; uncertain create outcomes are not retried automatically. Hosted authenticated behavior is unverified.

The updated Basundhara loan contract temporarily suspends the loan Re-KYC age limit while still requiring an active, verified, unexpired document. The frontend relies on the authenticated borrower lookup and does not compute that age limit. The group member drawer now distinguishes lookup failure, KYC, overdue and pending-application information and permits retrying the lookup; roster document counts do not determine eligibility. Global settings already support the documented language list, editable IDs and setting 16 Yes/No values through the authenticated BFF. Hosted authenticated flows and the deployed backend behavior remain unverified.

## 1. Existing Problems Discovered
1. **Monolithic Form Modal (`LosApplicationFormModal.tsx`)**: New/Edit workflows ran inside a crowded dialog without section navigation, unsaved navigation protection, or responsive 8/4 layout.
2. **Hardcoded Sample Values**: Contained hardcoded defaults (`"25000"`, `"12000"`, `"Dairy / Enterprise"`, `"Enterprise"`) that masked real member data.
3. **Missing Group Workflow Gating & Roster Fallbacks**: Allowed adding group members before scheme selection, fell back to manual member ID/name entry, and queried fixed page 1 (`per_page: 50`) without pagination controls.
4. **No ROI Slab Resolution / Live Quotation Engine**: Used `scheme.roiPercent` without checking `LoanSchemeSlab` amount bounds, effective dates, overlapping ambiguity, `maxDuration`, `amtPer1000`, or scheme-specific calculation methods.
5. **Missing Joint Holders Display/Entry & Previous History**: Individual applications omitted `cust_id_joint1` / `cust_id_joint2` inputs and historical loan / automatic cycle context; `LosApplicationDrawer.tsx` omitted `joint2_name`.
6. **Raw `fetch` in `los-client.ts` & Missing `AbortSignal` Forwarding**: LOS browser client bypassed `bffGet` / `bffMutate` and BFF handlers did not forward `request.signal`.
7. **Status Code Conflict**: Business spec mentioned initial status `= 3`, whereas `los-application.constants.ts` defines `3 = Rejected` (`1 = Submitted`, `2 = Approved`, `4 = Resubmission`).

---

## 2. Files Added & Modified

### Added
- `src/app/[locale]/(app)/los/applications/new/page.tsx` & `loading.tsx`
- `src/app/[locale]/(app)/los/applications/[id]/edit/page.tsx` & `edit/loading.tsx`
- `src/features/los/applications/schemas/loan-application.schema.ts`
- `src/features/los/applications/utils/loan-calculations.ts`
- `src/features/los/applications/utils/loan-application-payload.ts`
- `src/features/los/applications/hooks/useLoanApplicableSlab.ts`
- `src/features/los/applications/hooks/useLoanQuotation.ts`
- `src/features/los/applications/hooks/useLoanDisbursement.ts`
- `src/features/los/applications/components/LoanApplicationWorkspace.tsx`
- `src/features/los/applications/components/LoanApplicationHeader.tsx`
- `src/features/los/applications/components/LoanApplicationSteps.tsx`
- `src/features/los/applications/components/LoanBorrowerSection.tsx`
- `src/features/los/applications/components/LoanJointHolderSection.tsx`
- `src/features/los/applications/components/LoanPreviousHistory.tsx`
- `src/features/los/applications/components/LoanRequirementSection.tsx`
- `src/features/los/applications/components/LoanTenureField.tsx`
- `src/features/los/applications/components/LoanGroupSetup.tsx`
- `src/features/los/applications/components/LoanGroupMemberDrawer.tsx`
- `src/features/los/applications/components/LoanGroupMembersTable.tsx`
- `src/features/los/applications/components/LoanRepaymentSummary.tsx`
- `src/features/los/applications/components/LoanHouseholdAssessment.tsx`
- `src/features/los/applications/components/LoanDisbursementSection.tsx`
- `src/features/los/applications/components/LoanChargesSection.tsx`
- `src/features/los/applications/components/LoanGuarantorSection.tsx`
- `src/features/los/applications/components/LoanMortgageSection.tsx`
- `src/features/los/applications/components/LoanProjectsSection.tsx`
- `src/features/los/applications/components/LoanApplicationReview.tsx`
- `src/features/los/components/LoanLifecycleTimeline.tsx`
- `tests/loan-application-redesign.test.ts`
- `tests/loan-member-batch-workflow.test.ts`
- `tests/loan-member-batch-workspace-integration.test.tsx`
- `tests/loan-verification-credit-sanction-tracking.test.tsx`
- `src/features/los/applications/utils/member-batch-workflow.ts`
- `src/features/los/applications/components/LoanBatchChildren.tsx`
- `src/app/api/los/inspections/photo/route.ts`
- `src/features/los/utils/field-verification.ts`
- `src/features/los/utils/credit-assessment.ts`
- `src/features/los/utils/sanction-preview.ts`
- `src/features/los/utils/sanction-handoff.ts`
- `src/features/lms/disbursement/utils/disbursement-reconciliation.ts`
- `src/features/lms/repayment-schedule/utils/schedule-reconciliation.ts`
- `src/features/lms/loan-book/**` (`index.ts`, `types/loan-book.types.ts`, `services/loan-book.service.ts`, `services/loan-book-client.ts`, `components/LmsLoanBookView.tsx`, `components/LmsMemberLedgerView.tsx`)
- `src/app/api/lms/loan-book/route.ts`, `src/app/api/lms/loan-accounts/detail/route.ts`, `src/app/api/lms/member-ledger/route.ts`
- `src/app/[locale]/(app)/lms/loan-book/page.tsx`
- `tests/loan-disbursement-schedule-workflow.test.tsx`
- `docs/ui/LOAN_APPLICATION_UI.md`
- `docs/loan-application-backend-contract.md`
- `docs/loan-application-implementation-status.md`

### Modified
- `src/features/los/services/los-client.ts` (refactored to `bffGet`, `bffMutate`, `dedupeRequest`, `AbortSignal` forwarding, zero caching on sensitive data, targeted invalidation)
- `src/features/los/services/los.service.ts` (added `AbortSignal` parameter to all read operations)
- `src/app/api/los/**` (all routes forward `request.signal` to service layer; added `GET /api/los/inspections/photo` private binary proxy, multipart inspection validation, and `LoanApprovalAdd` validation)
- `src/features/los/components/LosFieldVerificationView.tsx` (two-column verification workspace, 5-item checklist initialized `false`, multipart `FormData` upload + protected photo stream, consented `FieldGPS` geolocation, server 422 field error mapping, post-save refresh)
- `src/features/los/components/LosCreditAssessmentView.tsx` (9-section Internal Loan Assessment Report consuming `LoanEligibilityCheck` + `LoanApplicationGet` + `Member360`, null mandatory rule handling, unavailable score/bureau notices, batch member selection)
- `src/features/los/components/LosApprovalView.tsx` (read-only appraisal dossier with inspection photo & eligibility summary, live stale-guarded `LoanSanctionPreview`, Monthly vs Balloon distinction, null APR & repricing notices, stage deductions, maker-checker remarks & duplicate prevention)
- `src/features/master/loan-roi-slabs/services/loan-roi-slabs-client.ts`, `src/features/onboarding/member-registration/services/member-client.ts`, `src/features/onboarding/member-360/services/member-360-client.ts` (added optional `AbortSignal`)
- `src/features/los/components/LosApplicationsView.tsx` (replaced create/edit modal trigger with router navigation to `/los/applications/new` and `/los/applications/[id]/edit`)
- `src/features/los/components/LosApplicationDrawer.tsx` (added `joint2_name` display and unified 10-stage `LoanLifecycleTimeline`)
- `src/features/los/components/LosTrackingView.tsx` (upgraded modal timeline to `LoanLifecycleTimeline` with real `Member360` KYC checklist)
- `src/features/los/index.ts` (exported `LoanApplicationWorkspace`)
- `src/lib/api/endpoints.ts` (added `loanBook` endpoints for `LoanBookList`, `LoanAccountGet`, `LoanMemberLedger` and BFF paths)
- `src/features/lms/disbursement/**` & `src/app/api/lms/disbursements/**` (`bffGet`/`bffMutate`/`AbortSignal` forwarding, `DD/MM/YYYY` date conversion, integer-paise preview reconciliation, cheque mode `2` removal, `1|3|4` mode gating, read-only bank destination, strict borrower active-open S/B filtering, two-column workspace, early final-tranche confirmation, timeout reconciliation guard, `savings_voucher` & `voucher_note` summary)
- `src/features/lms/repayment-schedule/**` & `src/app/api/lms/repayment-schedule/route.ts` (`as_on_date` cutoff support, `AbortSignal`, strict malformed number & missing status tracking, advance/waiver paise reconciliation without double-counting, formula-safe numeric CSV export, `Approval Pending` status)
- `src/features/lms/loan-accounts/services/**` & `src/app/api/lms/loan-accounts/route.ts` (`bffGet`, `AbortSignal`, `loan_account_id`/`application_id`/`group_id`/`member_id` filters)
- `src/app/[locale]/(app)/lms/{disbursement,repayment-schedule,member-ledger}/page.tsx` (`Suspense` boundaries for `useSearchParams`, real `LmsMemberLedgerView`)
- `messages/en.json`, `messages/bn.json`, `messages/hi.json`, `messages/or.json` (added workspace, 10-stage tracking, approval handoff, disbursement, repayment schedule, and loan book localization keys)

---

## 3. Feature Classification Matrix

| Capability | Status | Notes |
| --- | --- | --- |
| Dedicated `/los/applications/new` & `[id]/edit` workspace routes | **COMPLETE** | Verified in `next build` route output and `src/proxy.ts` menu path matching. |
| 5-section navigator (`Basic`, `Charges`, `Guarantor`, `Mortgage`, `Projects`) | **COMPLETE** | Full state preservation, N/A states driven by `scheme.isGuarantorReqd` / `isMortgageReqd`. |
| Individual Borrower search, registration details, up to 2 Joint Holders | **COMPLETE** (except Qualification) | Uses `MemberSearch`, `fetchMemberById`, `fetchMember360`, `fetchBorrowerLookup`. Educational qualification marked **BACKEND_REQUIRED**. |
| Previous Loan History & Automatic Read-Only Loan Cycle | **COMPLETE** | Calculated from historical `Member360.loans` without double-counting current app; First Loan badging & overdue/DPD display. |
| Scheme & ROI Slab Resolution with Precedence & Ambiguity Guard | **COMPLETE** | Rejects missing and overlapping ambiguous slabs; zero arbitrary rate fallbacks. |
| Combined Tenure + Verified Unit Control | **COMPLETE** | Fixed to verified scheme/slab schedule unit (`mst_appl_options` grp 22); enforces `maxDuration`. |
| Live Client Financial Quotation & Authoritative Preview | **PARTIAL / COMPLETE** | Exact BigInt paise engine (Reducing, Flat, Zero-interest, `amtPer1000`) **COMPLETE**; authoritative `LoanSanctionPreview` supported on saved/edited IDs; pre-application backend quote endpoint is **BACKEND_REQUIRED**. |
| Group Prerequisite Header Gating & Paginated Roster-Only Entry | **COMPLETE** | Header gates Add Member; searchable & paginated `fetchMemberships` roster; confirmation modal on Group/Branch/Scheme/FO change; grouped totals by frequency. |
| Per-Member Group Tenure, ROI, Purpose, Bank/SB Disbursement (`member_terms_mode: "member"` via `GrpIndvLn`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | Merged member-specific batch submission (`handlePersist` -> `createWorkspaceMemberBatchAttempt` -> `runWorkspaceMemberBatchPersist` -> `executeMemberBatch` -> `submitLoanMemberBatch` -> `resolveLoanBatchMembers`), per-member quotation, registered bank autofill & editable modes 1/3/4, masked review, UUID v4 idempotency/retry, and post-save `LoanBatchChildren`. Preserves legacy `submitLoanApplicationBulk` when `GrpIndvLn` is disabled; requires live Laravel session verification. |
| Loan Purpose Master Dropdown (`fetchLoanPurposes`) | **COMPLETE** | Connected in Group member drawer (`memberTermsMode`), Group header (legacy), and Individual mode. |
| Right-Side Household Assessment & FOIR Warning | **PARTIAL** | Full categorized assessment & FOIR arithmetic complete; Individual `LoanApplicationAdd` & itemized `mst_loan_application_household` columns are **BACKEND_REQUIRED**. |
| Right-Side Disbursement Mode (Cash, Bank autofill/masking, S/B selection) | **COMPLETE** | Uses `fetchDepositAccounts` active non-closed savings filter; auto-selects only when count === 1. |
| Charges, Guarantor, Mortgage sections & Idempotent Child Retry | **COMPLETE** | Preserves `persistedAppId` on retry; preview never posts accounting vouchers. |
| Loan Projects section | **PARTIAL** | Existing `LoanApplicationProject` fields supported; separate revenue, expenditure, and feasibility approval fields **BACKEND_REQUIRED**. |
| Application Status Semantics (`1 Submitted` vs `3 Rejected`) | **COMPLETE** | Uses verified constants; never defaults unsaved local drafts to `3`. |
| 10-Stage Vertical Tracking Timeline & Document Checklist | **COMPLETE** | Backed strictly by real recorded events & `Member360.kyc`, distinguishing `approval_pending` / `disbursement_pending` from completion, batch member selection, and explicit unpersisted Credit Assessment / Recommendation notes. |
| Field Verification Workspace (`LosFieldVerificationView.tsx` + `/api/los/inspections/photo`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | Two-column workspace, 5 mandatory checks initialized `false`, server-derived `all_verified`, multipart `LoanInspectionAdd`/`Edit` (`<= 5 MB` JPG/PNG/WEBP), private `GET /api/los/inspections/photo`, `FieldGPS` setting check, post-save refresh. |
| Credit Assessment Internal Report (`LosCreditAssessmentView.tsx` + `LoanEligibilityCheck`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | Internal assessment report separating FOIR, exposure, household persistence limits, `passed: null` mandatory rules, unavailable internal score / CIBIL gate (`ChkCibil`), savings link, and batch member selection. |
| Approval / Sanction & KFS Workspace (`LosApprovalView.tsx` + `LoanSanctionPreview` + `LoanApprovalAdd`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | Read-only appraisal dossier, stale-guarded & revalidated `sanction_ready === true`, repricing warning, null APR, Monthly vs Balloon schedule clarity, stage deductions, rejection/revision remark rules, and post-sanction Disbursement handoff (individual & group batch). |
| Loan Disbursement Listing, Creation Preview & Maker-Checker (`LmsDisbursementView.tsx`, `LmsDisbursementModal.tsx`, `LmsDisbursementApproveModal.tsx`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | Two-column workspace, `LoanDisbursementPreview` integer-paise reconciliation & `AbortSignal` stale guard, modes `1|3|4` only (mode `2`/cheque disabled), borrower-owned active open S/B filtering, Bank Transfer read-only destination & 20-char `reference_no`, early final-tranche confirmation, timeout reconciliation lock without auto-retry, checker approve/reject deletion notice, `savings_voucher` & `voucher_note` surfacing. |
| Repayment Schedule (`LmsRepaymentScheduleView.tsx` + `LoanScheduleList`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | `as_on_date` cutoff picker, `AbortSignal`, all status badges (`Paid`, `Partly Paid`, `Due`, `Overdue`, `Upcoming`, `Closed`, `Approval Pending`, `Unknown`), explicit malformed-number/missing-status checks, waiver & non-double-counted `advance_paid` reconciliation, formula-safe numeric CSV export. |
| Active Loan Book & Member Ledger (`LmsLoanBookView.tsx`, `LmsMemberLedgerView.tsx`) | **SOURCE_COMPLETE / RUNTIME_UNVERIFIED** | Live `LoanBookList` portfolio with `meta.summary` KPIs, aging buckets, `LoanAccountGet` 360° drawer (Schedule, Disbursements, Collections, Security/Charges, Ledger), and `LoanMemberLedger` principal statement. |
| Live End-to-End Authenticated Browser & Laravel Persistence Verification | **NOT_VERIFIED** | Source implementation, `typecheck`, scoped ESLint, unit/integration/regression tests, and `npm run build` passed. See [LOAN_FINAL_ACCEPTANCE_REPORT.md](./LOAN_FINAL_ACCEPTANCE_REPORT.md) for the complete status taxonomy across `SOURCE_COMPLETE`, `AUTOMATED_TEST_VERIFIED`, `BROWSER_VERIFIED`, `AUTHENTICATED_API_VERIFIED`, `BACKEND_REQUIRED`, and `NOT_VERIFIED`. |

---

## 4. Verification Results Observed

1. **`npm run typecheck`**: Passed (`exit code 0`, `0` errors across entire project).
2. **Scoped ESLint (`npx eslint --max-warnings=0 ...`)**: Passed (`exit code 0`, `0` errors, `0` warnings across all Prompt 4 & Prompt 5 touched files including `src/features/deposits/savings/{types,schemas,mappers}/deposit-account*`, `src/features/los/applications/{schemas/loan-application.schema.ts,hooks/useLoanDisbursement.ts,components/LoanApplicationWorkspace.tsx}`, `src/features/los/utils/sanction-handoff.ts`, `src/features/los/components/LosApprovalView.tsx`, `src/features/lms/disbursement/**`, `src/features/lms/loan-book/**`, `src/features/lms/repayment-schedule/**`, `tests/loan-acceptance-regressions.test.tsx`, and `tests/loan-disbursement-schedule-workflow.test.tsx`).
3. **Automated Test Suites (`node --import ./tests/ts-loader.mjs --test ...`)**: Passed (`115/115` tests across `35` suites in `20` test files, `0` failed, `0` skipped):
   - `tests/loan-acceptance-regressions.test.tsx` (7 tests across 4 suites covering savings account eligibility mapping, masked bank edit round-trip, route/permission boundaries, in-flight `AbortSignal` cancellation, financial mismatch guards, and 4-locale UI parity & non-ASCII rendered text)
   - `tests/loan-disbursement-schedule-workflow.test.tsx` (8 tests across 4 suites covering approval-to-disbursement handoff, disbursement paise reconciliation, modes `1|3|4`, date bounds, approve/reject & `savings_voucher`, `as_on_date` repayment schedule, malformed-field/missing-status checks, formula-safe CSV export, `LoanBookList`/`LoanAccountGet`/`LoanMemberLedger` clients, and 4-locale rendering)
   - `tests/loan-verification-credit-sanction-tracking.test.tsx`, `tests/loan-member-batch-workflow.test.ts`, `tests/loan-member-batch-workspace-integration.test.tsx`, `tests/loan-member-batch.test.ts`, `tests/loan-batch-mapping.test.ts`, `tests/loan-quote-request.test.ts`, `tests/loan-quote-field-errors.test.ts`, `tests/loan-quote-reconciliation.test.ts`, `tests/loan-application-redesign.test.ts`, `tests/loan-quote-contract.test.ts`, `tests/loan-form-accessibility.test.tsx`, `tests/loan-purposes.test.ts`, `tests/loan-charge-cap-regression.test.ts`, `tests/deposit-charges.test.ts`, `tests/fd-settlement-refinement.test.ts`, `tests/phase02-request-management.test.ts`, `tests/phase03-page-optimization.test.ts`, `tests/phase04-backend-integration.test.ts`
4. **`npm run build`**: Passed (`exit code 0`, Turbopack compiled in `15.6s`, TypeScript finished in `13.5s`, static pages `671/671` worker entries including `/[locale]/lms/disbursement`, `/[locale]/lms/repayment-schedule`, `/[locale]/lms/loan-book`, `/[locale]/lms/member-ledger`, `/api/lms/loan-book`, `/api/lms/loan-accounts/detail`, and `/api/lms/member-ledger`).
5. **Runtime, Browser & Authenticated Verification**: **NOT_VERIFIED** — No Playwright/Cypress runner is installed in `package.json`, Chrome DevTools MCP failed earlier (`DevToolsActivePort` ENOENT), and no authorized synthetic-data Laravel session was available.
6. **Remaining Backend & DBA Dependencies**:
   - Itemized household income/expense tables (`mst_loan_application_household`) remain unlinked in schema and blocked (`422`) on save (`BACKEND_REQUIRED`).
   - `ChkCibil = 1` blocks final sanction while no bureau table/integration exists (`bureau_verification_status: "unavailable"`, `internal_score: null`, `max_eligible_amount: null`).
   - Independent Credit Assessment & Loan Recommendation stages are not persisted as separate backend timeline events (`BACKEND_REQUIRED`).
   - Batch recovery across reloads lacks a backend `request_id`/`batch_id` lookup endpoint on `LoanApplicationList`, and `LoanDisbursementAdd` has no `request_id` idempotency key (`BACKEND_REQUIRED`).
   - `DepositAccountList` does not expose separate `appl_status_cd` / `operational_status_cd` properties (handled defensively in `deposit-account.mapper.ts` + `isEligibleBorrowerSavingsAccount` when supplied).
   - Downstream LMS servicing routes (`collections`, `adjustment`, `closure`, `par-npa`, `defaulters`, `reports`) remain static UI scaffolds pending dedicated backend BFF wiring.

## Prompt 6 handover — 2026-12-18 (partial implementation)

The integration guide explicitly says the package is a source-checked partial handover, not a verified deployment. Local route registration and menu permission mappings are documented, but authenticated HTTP responses, deployed routine bodies, branch-level assessment authorization, complete example responses and middleware error bodies are not verified. Laravel validation can return `{message, errors}` rather than the standard API error envelope. The guide takes precedence over stale copied examples.

- Credit assessment add/list: request and response fields and permissions are documented; frontend persistence and recommendation history remain **not implemented**. Assessment record-level branch authorization remains unverified. Writes have no idempotency guard and must not be retried automatically after uncertainty.
- Credit assessment timeline: the existing authenticated timeline endpoint displays `credit_assessment` events separately from approval events; recommendation detail and full history are not implemented.
- Batch recovery and member/account mapping: `LoanApplicationBatchGet` contract is documented, including scoped recovery and per-member application/account IDs. Reload-safe recovery and the new batch-get mapping are **not implemented**; current batch state remains in memory.
- Quote schedule: explicit server count/completeness fields are preserved and cross-checked with rows and financial totals. Legacy responses without these fields remain unconfirmed. Sanction schedule completeness is not yet integrated.
- Fee reconciliation: disbursement stage totals, when returned, are checked against current net charge rows; previously collected amounts are not deducted again. Sanction-stage reconciliation remains incomplete.
- CIBIL: the assessment view now shows the server blocker reason when blocked; no bureau clearance or score is inferred.
- Savings posting and final tranche: returned posting and rescheduling statuses are displayed, with warnings for pending/blocked outcomes. Full account/schedule reload after rescheduling remains incomplete.
- Savings eligibility: the candidate picker explicitly states that the server checks eligibility on submission. `DepositAccountList` does not expose approval status and no equivalent authoritative loan-specific pre-confirmation endpoint is supplied. This remains a backend contract gap.

Checks: typecheck and scoped ESLint passed. All 119 discovered tests passed after updating the date assertion to the new ISO request contract; the production build passed. The subsequent scoped rerun, including the stage-total assertion, passed all 14 tests; scoped ESLint also passed. Browser, authenticated Laravel, deployed authorization and database behavior remain unverified.

## Prompt 6.1 — financial validation and reschedule read-back

- Quote parsing now retains the documented schedule metadata. Validation rejects contradictory completeness/counts, checks sequence, principal continuity, totals and documented endpoint dates in paise, and distinguishes complete, partial and unavailable schedules. The shared quotation component shows the validated state and server schedule metadata.
- Approval now requires a complete sanction schedule and reconciled current fee-stage deductions and net disbursal. The displayed preview and the fresh pre-approval preview both pass the same gate. Rejection/revision remain independent of that gate. Informational settled/waived totals are not subtracted again.
- Public Laravel wire dates are DD/MM/YYYY; controller validation sees ISO after middleware. A shared API-client test captures outgoing quote, inspection, sanction, disbursement and schedule dates. The guide now distinguishes these boundaries.
- Savings pending/unknown status no longer displays an assumed posted balance or voucher. A successful final-tranche reschedule triggers account detail, schedule, book, account-list and timeline reads; a failed read leaves the mutation receipt available and permits read-only retry. Returned principal, interest and amount receivable are shown only when available.
- Automated verification: typecheck, scoped ESLint, 122 discovered tests and production build passed before the final localized mismatch message; final verification follows. No live posting, deployed Laravel, browser or database verification was performed. The date test captures the shared client wire request rather than exercising a live full browser-to-Laravel chain. Dedicated connected UI regressions for pending savings, fresh-preview changes and mutation/read-back failure remain outstanding.

Final verification after the localized approval warning: typecheck, scoped ESLint, the 18-test affected regression subset, and production build passed. The full 122-test suite passed immediately before that UI text-only change.

## Prompt 6.2 — authenticated batch recovery and member account mapping

Implemented: `LoanApplicationBatchGet` has a distinct response schema, endpoint registry entries, authenticated LOS server service and branch-scoped BFF GET, and a zero-cache browser client. The new-application page supplies organization/user scope from the server session. Before a member-batch POST the workspace stores only the request UUID, optionally augmented with batch ID on receipt; failure to store the reference prevents submission. Recovery reads the authenticated batch, checks reference, status, count and unique identities, and re-reads each application to verify batch/member identity before mounting member-specific child sections. A 403, 404, network failure, malformed result, empty or incomplete mapping retains the reference and does not cause a replacement submission. The workspace also accepts an explicit request ID and/or batch ID.

Sanction handoff now uses the batch endpoint instead of the first page of group applications. It checks each returned account against application, borrower and batch where present; unsanctioned members remain selectable without an account. Account lookup walks all pages, and an unverified mapping is shown as incomplete. Previously recorded Prompt 6 batch-recovery limitations are superseded by this section.

Call chains: workspace → `fetchLoanApplicationBatch` (`bffGet`) → `/api/los/applications/batch` → `getLoanApplicationBatch` → `api.get` → Laravel `LoanApplicationBatchGet`; per-member read-back uses the existing authenticated application-detail chain. Sanction uses the same batch chain followed by application detail and loan-account list read-backs. No frozen request, banking or household data is written to recovery storage.

Verification: typecheck, scoped ESLint, all 126 discovered tests, and production build passed. New tests exercise request/batch lookup through the browser BFF client with synthetic responses, identity reconciliation, forbidden/not-found behavior and sanction mapping; existing tests cover child section rendering. They do not mount the workspace and simulate a reload or execute the BFF/service against authenticated Laravel. Browser UI, deployed Laravel authorization and database behavior remain unverified. No database changes or financial transactions were performed.

## Prompt 6.3 — credit assessment persistence and recommendation history

Connected the documented assessment add/list endpoints through request and response schemas, authenticated LOS services, a protected BFF route and browser clients. The BFF checks application identity and authenticated branch for non-head-office users; Laravel remains responsible for `/los/applications` read/edit permission enforcement. This frontend check does not verify or replace Laravel's record-level branch authorization, which remains a production release blocker pending backend verification.

The credit-assessment view now records per-application recommendations, validates documented optional amounts, tenure, notes and condition arrays, and shows paginated audit history with the returned officer IDs, timestamps, recommendation, terms, notes, conditions and historical eligibility snapshot. Approval displays the same read-only history when permitted. Batch member selection uses the batch lookup. After a successful save the client requests current history, application detail and timeline; assessment detail is refreshed in the view. A positive recommendation never authorizes sanction: explicit CIBIL blocks and sanction blockers now independently prevent approval as well as the existing `sanction_ready` and reconciliation checks.

Writes use a per-application duplicate-click lock. Before submission, the frontend reads a paginated audit baseline. On uncertain outcome it keeps the entered draft and lock, reads history, and displays possible matches only when new audit IDs, actor ID, timestamp and payload agree. It does not automatically submit again or treat a matching reference as unique. Drafts and uncertain locks are in memory for the mounted workspace; they do not survive a full page reload.

Verification: typecheck, scoped ESLint, all 131 discovered tests and production build passed before the final numeric-precision adjustment. A final scoped rerun and build were started after that adjustment. Tests exercise the browser BFF client with synthetic responses, schema validation, paginated history, per-member submission locks, uncertain audit candidate matching, permission errors and CIBIL gates. They do not mount and interact with the editor or perform an authenticated Laravel request. No live branch authorization, browser, database or production transaction verification is claimed.

Final verification after the numeric-precision adjustment: typecheck, scoped ESLint, the 13-test affected regression subset and production build passed. The full 131-test suite passed immediately before that adjustment.

## A2 — New Loan Application pass

A1 contracts were read from `frontend_handover_a1` because `backend-contracts` was absent. Member-mode batch serialization now excludes unsupported fields and has strict BFF/service validation; savings candidates require explicit A1 status, primary ownership, open date and S/B detail, with paginated lookup and a verification warning. The workspace now verifies saved batch member identity, allows existing member Edit without creating a batch, refreshes member/batch/child records, and locks editing by status and opened account. A create response ID is retained on failed read-back and retry is read-only. Project funding includes `other_funding`, mortgage value/date checks were tightened, pending charges show their actual state, and required supporting records are warnings rather than a creation gate. See `docs/LOAN_APPLICATION_ACCEPTANCE.md` for limitations and per-section status.

Hosted Laravel, real KYC/eligibility, browser interaction and persistence are not verified. No browser runner is installed. Household ownership and immediate application-stage payment remain backend/DBA or business blockers. Several requested controls and mounted workflow tests remain incomplete; A2 is not production-certified.

Final A2 checks: `npm run typecheck`, scoped ESLint with `--max-warnings 0`, all 135 discovered automated tests, and `npm run build` passed after the final application edits. The new tests are synthetic client/mapper regressions, not mounted or authenticated workflow tests.
# Related deposit handover, 18 December 2026

The supplied loan contracts were unchanged from the latest integrated handover. The related deposit and finance-approval review, corrections and outstanding hosted verification are recorded in [DEPOSIT_API_HANDOVER_REVIEW.md](DEPOSIT_API_HANDOVER_REVIEW.md). No deployed Laravel authorization or transaction posting has been verified.

# Basundhara handover — 19 December 2026

The latest scheme list documents `default_repay_duration_cd`. The application now forwards the returned duration to quote and submission and blocks missing or inconsistent scheme/slab terms instead of guessing. Mortgage value is optional; absent values are not displayed as zero. Guarantor relationship and amount follow the updated optional-field contract; consent documents can be uploaded through the authenticated BFF after application creation. Project coordinates, existing-project status and start date are connected. Supplied purpose IDs are validated by the current Basundhara backend contract; project/verification completion is not enforced at submission. Hosted authenticated portal behavior remains unverified.

Verification for this update: typecheck, scoped ESLint, production build and all 176 automated tests passed. Multipart upload and duration tests use synthetic responses; no live application, document upload or backend authorization was tested.

Updated scheme/purpose handover: requirement values are preserved as true, false or null through the master mappers and application sections. Master full-replacement edits require an explicit decision when a requirement was unknown; a purpose status toggle cannot overwrite unknown with false. Group scheme changes retain members and queued data while invalidating their quotes for revalidation. The purpose handover states that project/verification requirements are catalogue information and are not yet enforced by the current loan routine; the workspace displays this limitation. Hosted checks and the release hold remain outstanding.

Scheme section review: the workspace labels guarantor/mortgage and purpose-specific project requirements only when their documented flags are present. False means optional, not prohibited; the frontend keeps optional sections and existing records accessible. Missing flags are shown as unknown rather than optional. The loan KYC warning distinguishes the loan lookup's decision from registration document counts. See [scheme and KYC backend notes](LOAN_APPLICATION_SCHEME_AND_KYC_BACKEND_NOTES.md) for the missing section applicability contract and hosted verification; no live borrower records were accessed.

Borrower validation correction: the workspace now searches the documented borrower-lookup fields (reference code, mobile or name), checks exact member identity across pages, and reports lookup failure separately from a confirmed eligibility block. It requests active borrowers without filtering out ineligible results so KYC, overdue and pending-application reasons can be shown; those checks remain enforced. A read-only retry is available. The same identifier search is used for group member lookups. Hosted borrower data and authorization have not been verified.

The subsequent supplied document is identical to the integrated handover. The workspace retains a saved draft until an individual or legacy-group create has returned a valid application ID. An uncertain create result now disables resubmission in the mounted workspace and directs the operator to the application list; it is not an authoritative outcome lookup, and the lock does not survive a reload. Continue manual reconciliation after reload. The release warning remains, and authenticated hosted portal submission, branch-denial behavior and group submission remain unverified.

The revised handover now specifies legacy/member batch fields and previous-outstanding clearing. Group requests omit prohibited payment, bank-name and previous-account fields and omit the unused center ID; strict BFF schemas distinguish the two modes. Member requests retain per-member destination and outstanding, and edit sends null only for an explicit clear. The earlier paragraph below describing these fields as unspecified is historical. The release remains incomplete and the page warning is not an enforcement gate.

Latest verification: typecheck, scoped ESLint and all 166 automated tests passed. The production build was run separately. These tests use synthetic responses and do not verify the hosted authenticated backend or financial transactions.

Verification: typecheck, scoped ESLint excluding the legacy application modal, and production build passed. All 165 regression tests passed before the final review-label and optional-mode UI adjustments; the final build and typecheck include those adjustments. The legacy modal has pre-existing ESLint errors and warnings, so the broader lint run did not pass. No authenticated Laravel or browser verification was performed.

The [new loan application handover](../backend-contracts/LOAN_APPLICATION_BASUNDHARA_2026_12_19.md) supersedes older application-stage payment assumptions. Individual create/edit no longer send `payment_mode_cd`, `bank_name` or `prev_account_id`; previous outstanding is an independent optional amount. The BFF rejects those prohibited fields on application create/edit, retains masked-account protection, and forwards the documented list purpose filter. The new application workspace explains the changed storage and release hold. Both previous-outstanding response spellings are accepted.

The new handover does not enumerate the exact `LoanApplicationBulkAdd` legacy or member-mode request and response fields, or state whether the earlier documented per-member payment/reference fields remain accepted. The existing bulk path has therefore not been represented as newly verified. Obtain the exact updated bulk contracts and authenticated deployed verification before production use. It also does not define whether an existing `prev_outs_amt` can be cleared with null; the frontend omits an empty edit instead of inventing clearing behavior. The selected payment mode and bank name are not persisted by application create/edit; optional destination details are stored only as documented.

The release is explicitly incomplete. The warning is informational and is not a production deployment gate. Hosted authenticated Laravel, authorization, real create/edit and downstream lifecycle behavior remain unverified; deployments must keep production integration disabled until backend release verification is complete.
