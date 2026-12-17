# MFIN Portal Loan Application Workspace UI Architecture

## Overview

The Loan Application module replaces the monolithic modal workflow with a responsive, locale-aware full-page workspace modeled after the Savings Account Opening experience:

- **Listing Page**: `/los/applications` (`src/features/los/components/LosApplicationsView.tsx`)
- **Create Route**: `/los/applications/new` (`src/app/[locale]/(app)/los/applications/new/page.tsx`)
- **Edit Route**: `/los/applications/[id]/edit` (`src/app/[locale]/(app)/los/applications/[id]/edit/page.tsx`)
- **Application Detail & Actions Drawer**: Retained via `LosApplicationDrawer.tsx` (Overview including both Joint Holder 1 & Joint Holder 2, Charges, Guarantors, Collateral/Mortgages, Projects, Deposit Freezes/Liens, 10-stage Lifecycle Timeline, and Eligibility/FOIR).

> Permission safety: `src/proxy.ts` authorizes subpaths matching `permissionPath.startsWith(\`${route}/\`)`, so any role with menu access to `/los/applications` can navigate to `/los/applications/new` and `/los/applications/[id]/edit`.

---

## Layout Structure & Design Tokens

The workspace (`LoanApplicationWorkspace.tsx`) uses an **8-column main panel + 4-column sticky sidebar** layout on wide viewports (`xl:grid-cols-12 xl:items-start`) inside the existing page scroll container:

1. **Header (`LoanApplicationHeader.tsx`)**:
   - Locale-aware breadcrumb (`/los/applications` → `New` / `Application #...`)
   - Ghost Back button with unsaved-changes guard
   - Application Number & real backend status badge (`Submitted`, `Approved`, `Rejected`, `Resubmission`, or `Unsaved draft (local)` prior to backend persistence)
   - Mode selector cards: **Individual Member Loan** (`cust_type_cd = 2`) vs **Group Loan (JLG / SHG)** (`cust_type_cd = 1`), locked when editing an existing record.
2. **Section Navigator (`LoanApplicationSteps.tsx`)**:
   - `01. Loan Application Basic`
   - `02. Loan Charges`
   - `03. Loan Guarantor` (shows `Not Applicable` when `scheme.isGuarantorReqd === false` and 0 guarantors entered)
   - `04. Loan Mortgage` (shows `Not Applicable` when `scheme.isMortgageReqd === false` and 0 assets entered)
   - `05. Loan Projects`
   - All entered draft state persists across section transitions.
3. **Left Content Area (`xl:col-span-8`)**:
   - **Individual Mode**:
     - `LoanBorrowerSection.tsx`: Shared `MemberSearch` (`@/features/lookups`), compact borrower KPI card (photo, code, branch/centre/group, mobile, DOB & age, KYC badge, membership status, active loan count, read-only Loan Cycle badge, outstanding & overdue exposure, existing pending application warning), and expandable registration details (`Member` + masked KYC documents from `Member360`).
     - `LoanJointHolderSection.tsx`: Optional up to 2 joint co-borrowers (`cust_id_joint1`, `cust_id_joint2`) using `MemberSearch` with duplicate & primary exclusion.
     - `LoanPreviousHistory.tsx`: Automatic read-only Loan Cycle (`qualifying historical loans + 1`) & historical loan exposure breakdown (`First Loan` badge when empty).
     - `LoanRequirementSection.tsx`: Date, Branch, Branch-scoped Field Officer (`StaffSelector` with `isFieldStaff={1}`), Loan Scheme (`LoanSchemeSetup` metadata badges), ROI Slab banner (active matched range, ambiguity/missing error alerts), combined `LoanTenureField` (`[ tenure ] [ verified unit ]`), and remarks.
   - **Group Mode (JLG/SHG)**:
     - `LoanGroupSetup.tsx`: Prerequisite header workflow enforcing Date, Branch, Centre (auto-populated from selected `GroupSearch`), Group, Loan Scheme, Field Officer, and Header Tenure/Remarks. Changing Group, Branch, Scheme, or Field Officer triggers `ConfirmDialog` before clearing dependent member drafts.
     - `LoanGroupMembersTable.tsx`: Participating members grid with validation status, View/Edit/Remove actions, and group aggregate totals separating installment sums strictly by compatible repayment frequency.
     - `LoanGroupMemberDrawer.tsx`: Two-column modal picker loading active group members exclusively via paginated & searchable `fetchMemberships` roster (no manual ID/name fallback; explicit page controls) alongside member quotation, previous history, and household assessment.
   - **Secondary Sections (`next/dynamic`, `{ ssr: false }`)**:
     - `LoanChargesSection.tsx` (Section 02): Read-only scheme charge/tax schedule preview (never posting accounting entries) + attached/queued application charges.
     - `LoanGuarantorSection.tsx` (Section 03): Guarantor attachment & release (`primaryMember`, `joint1`, `joint2` excluded from guaranteeing).
     - `LoanMortgageSection.tsx` (Section 04): Collateral valuation, coverage ratio, and release (deposit lien freezes kept separate in Application Drawer).
     - `LoanProjectsSection.tsx` (Section 05): Business & project financing profile.
4. **Right Sidebar (`xl:col-span-4 xl:sticky xl:top-4`)**:
   - `LoanRepaymentSummary.tsx`: Indicative financial quotation (semantic color coding: Blue principal, Violet ROI, Emerald installment/net disbursement, Amber total interest/charges) or Authoritative Backend Sanction Preview when `applicationId > 0`, plus expandable installment schedule preview.
   - `LoanHouseholdAssessment.tsx` (Individual mode): Compact summary + expandable family composition, 6 non-overlapping monthly income inputs, 7 non-loan expenditure inputs, internal vs external obligations, remaining disposable income, FOIR %, and negative-surplus red warning. Starts completely blank (all ₹25,000 / ₹12,000 sample defaults removed).
   - `LoanDisbursementSection.tsx`: Group 41 prioritized payment modes (`Cash`, `Bank Transfer`, `S/B Account`, plus `Bank Cheque`, `Adjustment`), conditional inputs per mode, Member Registration bank autofill + `Reset to Registered Bank Details` + `Confirm Account No` + masked display (`••••1234`), and eligible active non-closed S/B Account selector (`fetchDepositAccounts` auto-selecting only when count === 1).
5. **Sticky Bottom Footer & Review**:
   - Sticky action bar (`Cancel`, `Previous`, `Next`, `Review`, `Submit Application` / `Save Application`), `LoanApplicationReview.tsx` modal, and idempotent child-record retry (if application header succeeds and a child request fails, `persistedAppId` is preserved to prevent duplicate applications).

---

## Application Tracking Timeline Redesign

`src/features/los/components/LoanLifecycleTimeline.tsx` (used in `LosTrackingView.tsx` and the Timeline tab of `LosApplicationDrawer.tsx`) provides:
1. Real KYC & Document Verification Checklist summary counts from `Member360.kyc`.
2. Structured 10-stage vertical workflow timeline (`Application Created` through `Loan Disbursement`), hydrated solely from recorded backend `timelineEvents` and application metadata—never fabricating dates, officers, or completed stages.
3. Transparent audit log of all recorded workflow events including rejections, returns, and reinspection outcomes.

---

## Localization Coverage

All workspace labels, validation errors, calculation hints, secondary section headers, and 10-stage tracking lifecycle labels are translated across all four configured MFIN locales (`localePrefix: "never"`):
- `messages/en.json`
- `messages/bn.json`
- `messages/hi.json`
- `messages/or.json`
