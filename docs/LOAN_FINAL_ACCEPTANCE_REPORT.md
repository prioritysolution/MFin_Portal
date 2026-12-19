# MFIN Portal Loan Workflow — Final Acceptance & Readiness Report

**Repository:** `D:\Priority Work\MFin_Portal` (Next.js 16.4.6 / React 19 / TypeScript)  
**Target Backend:** Separate PrioSuiteLTE Laravel project (`priomicro_basundhara`)  
**Assessment Scope:** End-to-end Loan Origination System (LOS) & Loan Management System (LMS) across Prompts 1–5  
**Overall Readiness Verdict:** **`SOURCE_COMPLETE` + `AUTOMATED_TEST_VERIFIED` (Not yet production-certified pending `AUTHENTICATED_API_VERIFIED` and `BROWSER_VERIFIED`)**

> Do not infer live production certification from build/unit success alone. Runtime verification against an authorized synthetic-data Laravel environment and interactive browser viewport suite remain required before live financial cutover.

---

## 1. Status Taxonomy Used

- `SOURCE_COMPLETE` — Frontend components, mappers, BFF routes, services, types, and 4-locale UI strings (`en`, `bn`, `hi`, `or`) are implemented in `MFin_Portal`.
- `AUTOMATED_TEST_VERIFIED` — Covered by automated `node --test` suites (with mocked `fetch`/transport or pure logic assertions), `tsc --noEmit`, ESLint, and `next build`.
- `BROWSER_VERIFIED` — Interactive multi-viewport browser check (`360px` / `768px` / `1366px` / `1920px`) in an actual browser runner.
- `AUTHENTICATED_API_VERIFIED` — Live execution against an authorized synthetic-data Laravel backend session.
- `DATABASE_VERIFIED` — Database persistence / stored-procedure verification attested by the backend/DBA team.
- `BACKEND_REQUIRED` — Capability blocked or omitted by current Laravel API contract or database relationships.
- `DBA_CLARIFICATION_REQUIRED` — Schema / master catalog mapping requiring DBA/financial owner confirmation before cutover.
- `NOT_VERIFIED` — Not yet executed in this environment.

---

## 2. Prompt 5 Integration Fixes Applied

1. **Savings Account Eligibility & Schema Alignment (`04_LoanDisbursement.md` §8)**:
   - Added optional `appl_status_cd` and `operational_status_cd` to `depositAccountDtoSchema`, `DepositAccountDto`, `DepositAccount`, and `mapDepositAccountDto` (`src/features/deposits/savings/**`) so zod parsing does not strip these fields if returned by `GET /api/DepositAccountList`.
   - Updated `isEligibleBorrowerSavingsAccount` (`src/features/lms/disbursement/utils/disbursement-reconciliation.ts`) to require `depositTypeCd === 1`, `applStatusCd == null || applStatusCd === 2`, `(operationalStatusCd ?? statusCd) === 1 && isActive === true`, `!isClosed && !closingDate`, `custIdPrimary === expectedBorrowerId`, and matching `custTypeCd` (`2` Individual by default). Unified `useLoanDisbursement.ts` and `LmsDisbursementModal.tsx` on this helper.
   - Note: `FRONTEND_OPTIMIZED_API_CONTRACTS.md` documents that `DepositAccountList` currently returns `status_cd` (group 14 operational code) and `is_active`, without exposing separate `appl_status_cd` / `operational_status_cd` columns yet; when absent, eligibility relies on `status_cd = 1` + `is_active = true` + `!is_closed && !closing_date` while Laravel enforces SQL `Appl_Status_Cd = 2` on save.
2. **Masked Bank Account Edit Round-Trip (`LOAN_PORTAL_CONTRACT.md` §1 / `01_LoanApplication.md`)**:
   - Fixed `validateDisbursementDraft` (`src/features/los/applications/schemas/loan-application.schema.ts`) and `LoanApplicationWorkspace.tsx` (`allowMaskedAccount: mode === "edit"`) so unchanged masked `******7890` values returned to branch callers pass edit validation while `buildPaymentFieldsPayload` omits masked values from `LoanApplicationEdit`.
3. **Unresolved Batch Back-Navigation Guard (`01_LoanApplication.md`)**:
   - Updated `handleRequestBack` in `LoanApplicationWorkspace.tsx` so navigating via the in-app Back control while a member-specific batch is unresolved (`batchAttempt && !batchMapping`) triggers the same confirmation warning as `beforeunload`.
4. **Loan Book Account 360° Identity & Ledger Error Surfacing (`05_LoanBook.md`)**:
   - Updated `LmsLoanBookView.tsx` to verify `accDetail.loan_account_id === row.loan_account_id` before committing detail state and surface `LoanMemberLedger` errors explicitly instead of silently falling back to an empty table.

---

## 3. Feature-by-Feature Matrix (Mapped to Backend Contracts)

### A. `LOAN_PORTAL_CONTRACT.md` (Global Transport, Feature Flags, Masking, Master Pairings)
- **Source Implementation:** Protected BFF routing via `src/lib/client` (`bffGet`, `bffMutate`, `dedupeRequest`), `AbortSignal` forwarding across all BFF handlers and services, ISO internal dates converted once via `isoDateToApi` (`DD/MM/YYYY`), Option `22 ↔ 8` schedule-duration enforcement (`1→1, 2→2, 3→4, 4→4`), Cheque (`2`) disabled on loan disbursement, masked account preservation, 4-locale UI (`en`, `bn`, `hi`, `or`).
- **Files Involved:** `src/lib/api/client.ts`, `src/lib/api/api-dates.ts`, `src/lib/client/bff-client.ts`, `src/features/los/services/los-client.ts`, `src/features/lms/disbursement/**`, `messages/{en,bn,hi,or}.json`.
- **API Contract:** Global envelope, date middleware, masked `bank_account_no`, `GrpIndvLn`, `ChkCibil`, `FieldGPS`, Option Groups `8/18/19/22/23/34/37/38/39/40/41/49`.
- **Statuses:**
  - Source: `SOURCE_COMPLETE`
  - Automated Tests: `AUTOMATED_TEST_VERIFIED` (date conversion, request whitelists, masking, 4-locale parity & rendered labels)
  - Browser Verification: `NOT_VERIFIED` (no Playwright/Cypress installed; Chrome DevTools MCP failed with `DevToolsActivePort` ENOENT)
  - Authenticated API Verification: `NOT_VERIFIED`
  - Database Verification: Per backend docs, procedure signatures match deployed MariaDB metadata (`FRONTEND_API_CAPABILITIES.json`); live runtime remains `NOT_VERIFIED` in frontend run.
- **Remaining Limitations:** `household` item persistence `BACKEND_REQUIRED`; `ChkCibil = 1` blocks live sanction when bureau integration is `unavailable`; internal score & auto-FOIR sizing `BACKEND_REQUIRED`.

### B. `01_LoanApplication.md` (Quotation, Individual Add/Edit, Group Bulk & Member Batch `GrpIndvLn`)
- **Source Implementation:** Dedicated `/los/applications/new` and `/los/applications/[id]/edit` workspace (`LoanApplicationWorkspace.tsx`), `POST /api/los/applications/quote` -> `LoanApplicationQuote`, ROI slab precedence & gap rejection, individual save/edit round-trip with joint holders & calculated `loan_cycle`, group prerequisite gating, `GrpIndvLn` member-terms batch orchestration (`handlePersist -> runWorkspaceMemberBatchPersist -> executeMemberBatch -> submitLoanMemberBatch -> resolveLoanBatchMembers`) with UUID v4 idempotency, 201/200 replay, 409 conflict, member-indexed 422, out-of-order read-back reconciliation, and reload/back-navigation guard while unresolved.
- **Files Involved:** `src/app/api/los/applications/route.ts`, `src/app/api/los/applications/quote/route.ts`, `src/features/los/applications/**`, `src/features/los/services/los*.ts`, `src/features/los/schemas/*.ts`.
- **API Contract:** `POST /api/LoanApplicationQuote`, `GET /api/LoanApplicationList`, `GET /api/LoanApplicationGet`, `POST /api/LoanApplicationAdd`, `POST /api/LoanApplicationBulkAdd` (`member_terms_mode: "member"`), `POST /api/LoanApplicationEdit`, `POST /api/LoanApplicationStatus`, `GET /api/LoanBorrowerLookup`.
- **Statuses:**
  - Source: `SOURCE_COMPLETE`
  - Automated Tests: `AUTOMATED_TEST_VERIFIED` (`loan-quote-*`, `loan-application-redesign`, `loan-batch-mapping`, `loan-member-batch*`, `loan-member-batch-workspace-integration`, `loan-form-accessibility`, `loan-acceptance-regressions`)
  - Browser Verification: `NOT_VERIFIED`
  - Authenticated API Verification: `NOT_VERIFIED`
  - Database Verification: `NOT_VERIFIED`
- **Remaining Limitations:** Full reload recovery of an interrupted `member_terms_mode: "member"` batch without storing sensitive PII in localStorage is limited because `LoanApplicationList` lacks a `request_id` / `batch_id` lookup filter (`BACKEND_REQUIRED`). Legacy `LosApplicationFormModal.tsx` remains exported in `src/features/los/index.ts` although `/los/applications` navigates to `/los/applications/new` and `[id]/edit`.

### C. `02_LoanApplicationChildren.md` (Charges, Guarantors, Mortgages, Projects, Deposit Freezes)
- **Source Implementation:** Independent per-section tabs for Individual mode and `LoanBatchChildren.tsx` for reconciled member applications (`application_id` / `cust_id_primary` / `batch_id` verified before writes, queued child retry & duplicate-write lock on uncertain child mutations, scheme mandatory flags `isGuarantorReqd` / `isMortgageReqd`, active member guarantor exclusion of primary/joint holders).
- **Files Involved:** `src/features/los/applications/components/{LoanChargesSection,LoanGuarantorSection,LoanMortgageSection,LoanProjectsSection,LoanBatchChildren}.tsx`, `src/app/api/los/{charges,guarantors,mortgages,projects,deposit-freezes}/route.ts`.
- **API Contract:** `LoanApplicationCharge*`, `LoanApplicationGuarantor*`, `LoanApplicationMortgage*`, `LoanApplicationProject*`, `LoanApplicationDepositFreeze*`.
- **Statuses:**
  - Source: `SOURCE_COMPLETE`
  - Automated Tests: `AUTOMATED_TEST_VERIFIED` (`loan-member-batch-workspace-integration.test.tsx`, `loan-application-redesign.test.ts`, `loan-charge-cap-regression.test.ts`)
  - Browser Verification: `NOT_VERIFIED`
  - Authenticated API Verification: `NOT_VERIFIED`
  - Database Verification: `NOT_VERIFIED`
- **Remaining Limitations:** Separate project revenue, expenditure, and feasibility approval fields are `BACKEND_REQUIRED`.

### D. `03_LoanVerificationApproval.md` (Field Verification, Credit Assessment, Timeline Tracking, Approval/Sanction & Account Handoff)
- **Source Implementation:**
  - `LosFieldVerificationView.tsx`: Two-column verification desk, 5 mandatory checks initialized `false`, server-derived `all_verified`, single multipart `photo` upload (`<= 5 MB`, `jpg/jpeg/png/webp`), protected binary `GET /api/los/inspections/photo`, consented `FieldGPS` capture, 422 field error mapping, post-save refresh.
  - `LosCreditAssessmentView.tsx`: 9-section internal credit report backed by `LoanEligibilityCheck` + `LoanApplicationGet` + `Member360`, explicit `not_evaluated` (`passed: null`) mandatory rule handling, unavailable score & `ChkCibil` blocker preservation.
  - `LosTrackingView.tsx` & `LoanLifecycleTimeline.tsx`: Evidenced 10-stage vertical timeline (`LoanApplicationTimeline`) without fabricated timestamps/assessment events.
  - `LosApprovalView.tsx` & `sanction-handoff.ts`: Read-only appraisal dossier, stale-guarded & pre-submit revalidated `LoanSanctionPreview` (`sanction_ready === true`), repricing notice, nullable APR, Monthly vs Balloon distinction, rejection/revision remark rules, and post-sanction Disbursement handoff (individual & group batch).
- **Files Involved:** `src/features/los/components/{LosFieldVerificationView,LosCreditAssessmentView,LosTrackingView,LoanLifecycleTimeline,LosApprovalView}.tsx`, `src/features/los/utils/{field-verification,credit-assessment,sanction-preview,sanction-handoff}.ts`, `src/app/api/los/{inspections,inspections/photo,approvals,sanction-preview,applications/[id]/eligibility,applications/[id]/timeline}/route.ts`.
- **Statuses:**
  - Source: `SOURCE_COMPLETE`
  - Automated Tests: `AUTOMATED_TEST_VERIFIED` (`loan-verification-credit-sanction-tracking.test.tsx`, `loan-disbursement-schedule-workflow.test.tsx`)
  - Browser Verification: `NOT_VERIFIED`
  - Authenticated API Verification: `NOT_VERIFIED`
  - Database Verification: `NOT_VERIFIED`
- **Remaining Limitations:** Independent Credit Assessment and Recommendation timeline stages are not persisted by backend (`BACKEND_REQUIRED`). While `ChkCibil = 1`, sanction remains blocked with `422` (`BACKEND_REQUIRED`).

### E. `04_LoanDisbursement.md` (Disbursement Listing, Preview Reconciliation, Tranche Add & Maker-Checker)
- **Source Implementation:** `LmsDisbursementView.tsx`, `LmsDisbursementFilters.tsx`, `LmsDisbursementModal.tsx`, `LmsDisbursementApproveModal.tsx`, `LmsDisbursementDetailModal.tsx`, `disbursement-reconciliation.ts`, `disbursement-client.ts`, `disbursement.service.ts`, and `/api/lms/disbursements/**`. Mode `2` (Cheque) and `cheque_no` disabled at type, UI, BFF (`422`), and service layers. Supports Cash (`1`), Bank Transfer (`3`, read-only destination + `reference_no <= 20`), and borrower S/B Account (`4`). Enforces integer-paise preview reconciliation, `AbortSignal` stale cancellation, early final-tranche confirmation, maker-checker pending restrictions, and uncertain-timeout reconciliation lock without automatic retries.
- **Statuses:**
  - Source: `SOURCE_COMPLETE`
  - Automated Tests: `AUTOMATED_TEST_VERIFIED` (`loan-disbursement-schedule-workflow.test.tsx`, `loan-acceptance-regressions.test.tsx`)
  - Browser Verification: `NOT_VERIFIED`
  - Authenticated API Verification: `NOT_VERIFIED`
  - Database Verification: `NOT_VERIFIED`
- **Remaining Limitations:** No backend idempotency `request_id` exists on `LoanDisbursementAdd` (`BACKEND_REQUIRED`). `DepositAccountList` does not yet emit explicit `appl_status_cd` / `operational_status_cd` properties (handled defensively when present and via `status_cd=1` + `is_active=true` + SQL validation in Laravel). External bank UTR settlement requires separate bank reconciliation outside accounting voucher posting.

### F. `05_LoanBook.md` (Loan Book, Account 360°, Repayment Schedule, Member Ledger)
- **Source Implementation:** Dedicated `/[locale]/lms/loan-book`, `/[locale]/lms/repayment-schedule`, and `/[locale]/lms/member-ledger` routes backed by `LoanBookList`, `LoanAccountGet`, `LoanScheduleList` (`as_on_date`), and `LoanMemberLedger`. Preserves server `meta.summary` totals separately from visible page rows, enforces malformed-number & missing-status tracking without `0`/`Upcoming` fallback, supports all statuses (`Paid`, `Partly Paid`, `Due`, `Overdue`, `Upcoming`, `Closed`, `Approval Pending`, `Unknown`), non-double-counted `advance_paid` & waivers reconciliation, and formula-injection-safe numeric CSV export.
- **Statuses:**
  - Source: `SOURCE_COMPLETE`
  - Automated Tests: `AUTOMATED_TEST_VERIFIED` (`loan-disbursement-schedule-workflow.test.tsx`, `loan-acceptance-regressions.test.tsx`)
  - Browser Verification: `NOT_VERIFIED`
  - Authenticated API Verification: `NOT_VERIFIED`
  - Database Verification: `NOT_VERIFIED`

### G. `06_LoanCollection.md`, `07_LoanAdjustmentClosure.md`, `08_LoanMonitoring.md` (Downstream Servicing & Monitoring Screens)
- **Inspection Result:** Routes exist under `src/app/[locale]/(app)/lms/{collections,recovery,advance-collection,overdue-recovery,adjustment,closure,par-npa,defaulters,reports,amortization}/page.tsx`. However:
  - `/lms/collections`, `/lms/par-npa`, `/lms/defaulters`, `/lms/reports` (`src/features/lms/components/Lms*View.tsx`) use local sample arrays (`lms-data.ts`).
  - `/lms/adjustment`, `/lms/closure`, `/lms/recovery`, `/lms/overdue-recovery`, `/lms/advance-collection`, `/lms/amortization` render `LoanScreenView` backed by `src/features/loan/loan-screen.data.ts` (static UI scaffold).
  - Prompts 1–4 explicitly scoped LOS -> Sanction -> Disbursement -> Schedule -> Loan Book -> Member Ledger; full backend BFF integration for `06_LoanCollection.md`, `07_LoanAdjustmentClosure.md`, and `08_LoanMonitoring.md` (`LoanCollection*`, `LoanAdjustment*`, `LoanClosure*`, `LoanParSummary`, `LoanDefaulterList`) was **not requested** in Prompts 1–5 and remains untouched outside Prompt 4/5 regression scope.
- **Statuses:**
  - Source (Routes & Static Screen Scaffolds): Present (`NOT_VERIFIED` for live API integration; **Live BFF Wiring:** `BACKEND_REQUIRED` / Separate LMS Servicing Phase)
  - Regression Verification: `AUTOMATED_TEST_VERIFIED` (Prompts 1–5 changes did not alter or break existing downstream pages/routes in `next build` & `tsc`)
  - Database / Backend / Browser E2E: `NOT_VERIFIED`

---

## 4. Verification Summary & Remaining Blockers

1. **Automated Verification (Latest Run After Final Edits):** Recorded in `docs/loan-application-implementation-status.md` (`npm run typecheck`, scoped ESLint, all unit/integration/regression tests across `node --test`, and `npm run build`).
2. **Genuine Blockers Preventing Full Production Certification:**
   - **Browser Verification (`BROWSER_VERIFIED = NOT_VERIFIED`):** Project `devDependencies` include no browser test runner (no Playwright, Cypress, or Puppeteer), and earlier Chrome DevTools MCP connection failed with `DevToolsActivePort` ENOENT. Manual or dedicated Playwright verification at `360px`, `768px`, `1366px`, and `1920px` across light/dark modes and `en/bn/hi/or` is still required.
   - **Authenticated API Verification (`AUTHENTICATED_API_VERIFIED = NOT_VERIFIED`):** No authorized synthetic-data session / bearer credentials are available in this workspace to execute live create → verification → eligibility → sanction → disbursement → checker approve → schedule/ledger cycles against Laravel.
   - **DBA / Financial Owner Sign-Off (`DBA_CLARIFICATION_REQUIRED` / `BACKEND_REQUIRED`):** Confirm Basundhara `ChkCibil` & ledger mappings (`mst_acct_default`), resolve `mst_loan_application_household` schema linkage, and complete the separate Laravel verification run.

## Prompt 6 contract handover update — 2026-12-18

**Acceptance: NOT COMPLETE.** This update supersedes earlier statements that assessment persistence and timeline events lack backend endpoints: the handover now documents assessment add/list and timeline events, but the frontend add/list and history workflow are not yet connected. Record-level assessment branch authorization and deployed behavior are not verified. The handover itself identifies missing complete response examples and unverified middleware errors.

Implemented in this pass: server-declared quote schedule completeness with count and financial reconciliation; assessment timeline event recognition; display of the CIBIL blocker reason; disbursement charge-stage cross-checks; server savings-post and final-tranche reschedule status display; an explicit savings-candidate notice; and ISO disbursement request dates. Savings eligibility is authoritatively validated by Laravel at write time; the supplied account list does not establish approval before confirmation.

Still required: connected assessment persistence/history, authenticated batch recovery across reloads and per-member account mapping using batch-get, sanction fee/schedule reconciliation, and explicit account/schedule reload following final-tranche rescheduling. These are implementation gaps except the pre-confirmation savings eligibility endpoint and unverified authorization/deployment details, which require backend clarification or verification. No production acceptance, live API, browser, or database verification is claimed.

Typecheck, scoped ESLint, the 119 discovered tests, and production build passed during this pass; see the implementation tracker for details and subsequent verification.

## Prompt 6.1 update

Quotation completeness now incorporates server flags, counts, principal continuity, totals and due dates. Sanction approval additionally requires a complete and financially reconciled preview, including on the fresh pre-submit request. Pending or unknown savings posting is not presented as a completed credit. A rescheduled final tranche initiates read-only account, schedule, book and timeline refreshes with a retry that does not repeat the mutation. The handover guide now distinguishes the DD/MM/YYYY Laravel wire format from ISO controller/form dates.

Typecheck, scoped ESLint, 122 discovered tests and production build passed before the final localized mismatch message; final verification is recorded in the tracker. The new date test exercises the actual shared API client, not a live end-to-end browser/BFF/Laravel session. Dedicated connected UI tests for pending posting, changed fresh preview and read-back failure remain outstanding. Authenticated backend and browser verification remain unperformed; this is not production acceptance.

Final verification after the localized approval warning: typecheck, scoped ESLint, the 18-test affected regression subset, and production build passed; the full 122-test suite passed immediately before that UI text-only change.

## Prompt 6.2 — batch recovery update

The workspace now retains scoped recovery identifiers before member-batch submission and recovers the documented batch through the authenticated BFF. It verifies every returned application/member/batch relationship before exposing member child sections. A 404 or other uncertain read does not resubmit or clear the reference. Sanction handoff uses the recovered batch and verifies individual loan accounts; members without loan accounts remain present. Earlier statements that these integrations are not implemented are superseded.

Typecheck, scoped ESLint, all 126 discovered tests and production build passed. The new tests use synthetic BFF responses and exercise the connected browser client and reconciliation, but do not mount the workspace across a reload or exercise the actual authenticated BFF-to-Laravel path. Live authorization, browser and database verification remain outstanding. No production financial posting or database modification occurred.

## Prompt 6.3 — credit assessment update

Credit assessment add/list is connected through the protected BFF and Laravel service. The assessment view provides recommendation entry and paginated audit history, including historical eligibility snapshots; the approval dossier can display the same history subject to permissions. Uncertain writes retain the draft and lock while the frontend reads history and presents possible audit-ID matches; they are not automatically repeated. The CIBIL and sanction readiness gates remain mandatory. Earlier statements that frontend assessment persistence/history is not implemented are superseded.

Laravel's own record-level branch authorization remains **unverified and a production exposure blocker**. The BFF separately checks authenticated branch against application detail for non-head-office users; this is not evidence of the backend correction. The new automated tests use synthetic BFF responses and do not mount the editor or verify authenticated deployed behavior. The in-memory uncertain-write lock and draft do not survive a full page reload. No database changes or production financial transactions were made. See the implementation tracker for verification results.

Final verification: all 131 discovered tests passed before the numeric-precision adjustment; afterward typecheck, scoped ESLint, the 13-test affected subset and production build passed.

## A2 application-only update

The A1 handover was consumed from `frontend_handover_a1`. The application workspace now applies strict member batch payload rules, verified savings selection, existing batch-member edit/read-back and improved charge, mortgage, guarantor and project validation. Detailed per-section status, unfinished controls and verification limits are in `docs/LOAN_APPLICATION_ACCEPTANCE.md`. Hosted Laravel and browser behavior remain unverified; household persistence and immediate application-stage charge collection remain unresolved.

A2 verification: typecheck, scoped ESLint with zero warnings, all 135 discovered automated tests, and the production build passed. Mounted browser and authenticated backend verification remain outstanding.

### Charges screen slab correction

The workspace now presents validated server-quoted slab fees per borrower and relies on Laravel to attach application-stage charges on save. Persisted charge records remain separate from the current quotation; a post-create read refreshes them. Extra charges remain available after save. This source change has not been verified against an authenticated deployment or in a browser.

### Deposit liens and session drafts

A saved application or reconciled batch member now has a Deposit Liens section using the existing authenticated lien and deposit-account APIs. New liens require user confirmation and read-back; uncertain outcomes require refresh. The application sidebar separates quotation, household and disbursement. Create-mode drafts are session-scoped encrypted ciphertext, restored explicitly, and cleared on submission initiation and logout. The draft is not a backend application and does not post a transaction. Backend authorization, lien balance changes, browser logout behavior and deployed financial semantics remain unverified; see `LOAN_APPLICATION_BACKEND_NOTES.md`.

Verification: typecheck, scoped ESLint, 22 affected automated tests, and production build passed. New lien tests cover pre-save gating and initial loading behavior; session-draft lifecycle, real browser interaction, deployed authorization and lien transactions have not been verified end to end.

### Updated lien handover

The frontend now follows the supplied full-freeze, scoped-list and uncertain-write contracts. Recovery identifiers survive reload and an explicit operator acknowledgment follows authenticated read-back; no automatic retry or forced release is used. The shared application drawer uses the same lien workflow. Quote metadata and estimated net are checked against the new handover. Hosted HTTP release, authenticated branch permissions, actual posting, the session recovery flow in a real browser, and complete database concurrency behavior remain unverified. Household persistence remains blocked pending an approved ownership design and API contract.

Verification: 144 discovered tests, typecheck and scoped ESLint passed. The production build passed before the final defensive logout guard. The added tests use synthetic responses and do not establish deployed authorization, transaction behavior, or an interactive browser recovery.

The protected BFF forwards documented lien edits, but no edit UI is exposed. Forced release is rejected at the BFF until a separately privileged backend contract is available. Final verification after the optional-purpose quotation and BFF changes: 144 discovered tests, typecheck, scoped ESLint and production build passed; authenticated deployment and interactive browser behavior remain unverified.

### Latest household contract

The frontend now supports the documented nine household fields for individual applications and member-mode group batches, including optional input, per-member payload isolation, edit omission/partial merge/removal and application-identity read-back. Legacy group applications retain their separate flat member totals. This replaces earlier statements in this report that those individual/member household fields were blocked. Backend metadata and schema statements originate in the supplied handover; no hosted authenticated persistence, browser workflow, or database changes were performed here.
# Related deposit handover, 18 December 2026

See [DEPOSIT_API_HANDOVER_REVIEW.md](DEPOSIT_API_HANDOVER_REVIEW.md) for the savings status correction, ledger checks, recovery limitations and backend release hold. This source-level work does not constitute hosted or authenticated acceptance.

# Basundhara handover — 19 December 2026

The latest handover adds scheme-provided repayment duration and documents application child fields. The frontend uses the returned duration, preserves unknown financial values, supports consent file upload after application creation and connects documented project location and status fields. Purpose validation is reported in the Basundhara contract, but project/verification completion is not enforced at submission. Hosted authenticated verification remains outstanding.

The latest scheme and purpose contracts preserve nullable requirement flags. The frontend retains unknown values and requires an explicit choice before full master edits; it keeps optional application sections accessible and preserves group member drafts across scheme changes. The purpose handover states that the current loan routine does not yet enforce project/verification catalogue flags. Hosted authenticated quote, create, read-back, authorization and group checks remain outstanding; the release warning remains informational, not a production gate.

The revised handover clarifies both bulk request modes and supports explicit null to clear previous outstanding. Frontend payloads and BFF validation were updated accordingly. Hosted authenticated testing and production release approval remain outstanding.

Application-stage payment mode, bank name and previous account ID are no longer sent by individual create/edit. See [the implementation tracker](loan-application-implementation-status.md) and [new handover](../backend-contracts/LOAN_APPLICATION_BASUNDHARA_2026_12_19.md). Production release remains incomplete; the UI warning is not an enforcement mechanism and hosted authenticated verification has not been performed.
# Individual atomic creation contract update

The updated Basundhara project contract adds paired revenue/expenditure and administrator feasibility approval. Portal support uses the authenticated BFF and preserves the server sanction preview gates. The handover reports that the sanction-save routine references a missing `Application_Amount` column; backend schema alignment and authenticated hosted verification are still required before sanction can be considered ready.

The portal now sends queued individual guarantors, mortgages and project data with `LoanApplicationAdd`, validates the documented child limits, and reconciles the saved child records before proceeding. Consent documents and deposit liens remain separate. This is a frontend integration against the supplied contract; hosted authenticated creation, transaction rollback and branch authorization have not been verified. No automated checks were run for this update.

