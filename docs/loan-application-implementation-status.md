# MFIN Portal Loan Application Implementation Status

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
- `docs/ui/LOAN_APPLICATION_UI.md`
- `docs/loan-application-backend-contract.md`
- `docs/loan-application-implementation-status.md`

### Modified
- `src/features/los/services/los-client.ts` (refactored to `bffGet`, `bffMutate`, `dedupeRequest`, `AbortSignal` forwarding, zero caching on sensitive data, targeted invalidation)
- `src/features/los/services/los.service.ts` (added `AbortSignal` parameter to all read operations)
- `src/app/api/los/**` (all 13 routes forward `request.signal` to service layer)
- `src/features/master/loan-roi-slabs/services/loan-roi-slabs-client.ts`, `src/features/onboarding/member-registration/services/member-client.ts`, `src/features/onboarding/member-360/services/member-360-client.ts` (added optional `AbortSignal`)
- `src/features/los/components/LosApplicationsView.tsx` (replaced create/edit modal trigger with router navigation to `/los/applications/new` and `/los/applications/[id]/edit`)
- `src/features/los/components/LosApplicationDrawer.tsx` (added `joint2_name` display and unified 10-stage `LoanLifecycleTimeline`)
- `src/features/los/components/LosTrackingView.tsx` (upgraded modal timeline to `LoanLifecycleTimeline` with real `Member360` KYC checklist)
- `src/features/los/index.ts` (exported `LoanApplicationWorkspace`)
- `messages/en.json`, `messages/bn.json`, `messages/hi.json`, `messages/or.json` (added workspace and 10-stage tracking localization keys)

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
| Per-Member Group Tenure, ROI, Bank/SB Disbursement Persistence | **BACKEND_REQUIRED** | `LoanApplicationBulkAddMember` only persists amount, purpose text, and household totals. |
| Loan Purpose Master Dropdown | **BACKEND_REQUIRED** | No purpose master endpoint exists; accepts optional numeric `purpose_id` on Individual and `loan_purpose` text on Group members. |
| Right-Side Household Assessment & FOIR Warning | **PARTIAL** | Full categorized assessment & FOIR arithmetic complete; Individual `LoanApplicationAdd` & itemized `mst_loan_application_household` columns are **BACKEND_REQUIRED**. |
| Right-Side Disbursement Mode (Cash, Bank autofill/masking, S/B selection) | **COMPLETE** | Uses `fetchDepositAccounts` active non-closed savings filter; auto-selects only when count === 1. |
| Charges, Guarantor, Mortgage sections & Idempotent Child Retry | **COMPLETE** | Preserves `persistedAppId` on retry; preview never posts accounting vouchers. |
| Loan Projects section | **PARTIAL** | Existing `LoanApplicationProject` fields supported; separate revenue, expenditure, and feasibility approval fields **BACKEND_REQUIRED**. |
| Application Status Semantics (`1 Submitted` vs `3 Rejected`) | **COMPLETE** | Uses verified constants; never defaults unsaved local drafts to `3`. |
| 10-Stage Vertical Tracking Timeline & Document Checklist | **COMPLETE** | Backed strictly by real recorded events & `Member360.kyc`. |
| Live End-to-End Authenticated Browser & Laravel Persistence Verification | **NOT_VERIFIED** | Verified via unit tests, typecheck, targeted ESLint, and production build; live browser session against Laravel backend was not executed in this run. |

---

## 4. Verification Results Observed

1. **`npm run typecheck`**: Passed (`exit code 0`, 0 errors across entire project).
2. **Targeted ESLint (`src/features/los/applications`, `LoanLifecycleTimeline.tsx`, `los-client.ts`, new/edit routes, `tests/loan-application-redesign.test.ts`)**: Passed (`exit code 0`, 0 errors, 0 warnings). *(Note: Legacy LOS files such as `approvals/route.ts`, `charges/route.ts`, and `LosFieldVerificationView.tsx` still contain pre-existing repo lint findings intentionally outside this task scope.)*
3. **Unit & Regression Test Suite**: All 5 suites passed (`47/47` tests passed, `0` failed):
   - `tests/loan-application-redesign.test.ts`: `10/10` passed
   - `tests/agent-commission-validation.test.ts`: `3/3` passed
   - `npm run test:phase02`: `15/15` passed
   - `npm run test:phase03`: `10/10` passed
   - `npm run test:phase04`: `9/9` passed
4. **`npm run build`**: Passed (`exit code 0`, compiled in `39.2s`, TypeScript finished in `63s`, static pages `657/657`), generating routes `/[locale]/los/applications/new` and `/[locale]/los/applications/[id]/edit`.
