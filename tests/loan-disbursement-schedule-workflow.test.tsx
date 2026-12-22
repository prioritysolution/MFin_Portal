import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import {
  filterSupportedDisbursementModes,
  getDisbursementChargeRowKey,
  isEligibleBorrowerSavingsAccount,
  reconcileDisbursementPreview,
  validateDisbursementDateBounds,
} from "../src/features/lms/disbursement/utils/disbursement-reconciliation";
import {
  fetchDisbursementPreview,
  fetchDisbursements,
  submitDisbursementAdd,
  submitDisbursementApprove,
} from "../src/features/lms/disbursement/services/disbursement-client";
import { LmsDisbursementView } from "../src/features/lms/disbursement/components/LmsDisbursementView";
import { LmsDisbursementApproveModal } from "../src/features/lms/disbursement/components/LmsDisbursementApproveModal";
import { LmsDisbursementDetailModal } from "../src/features/lms/disbursement/components/LmsDisbursementDetailModal";
import {
  fetchLoanAccountDetail,
  fetchLoanBook,
  fetchLoanMemberLedger,
} from "../src/features/lms/loan-book/services/loan-book-client";
import { LmsLoanBookView } from "../src/features/lms/loan-book/components/LmsLoanBookView";
import { LmsMemberLedgerView } from "../src/features/lms/loan-book/components/LmsMemberLedgerView";
import { mapLoanScheduleRow } from "../src/features/lms/repayment-schedule/mappers/repayment-schedule.mapper";
import { fetchRepaymentSchedule } from "../src/features/lms/repayment-schedule/services/repayment-schedule-client";
import {
  buildRepaymentScheduleCsv,
  escapeCsvCell,
  reconcileRepaymentSchedule,
} from "../src/features/lms/repayment-schedule/utils/schedule-reconciliation";
import { LmsRepaymentScheduleView } from "../src/features/lms/repayment-schedule/components/LmsRepaymentScheduleView";
import {
  buildDisbursementHandoffHref,
  buildSanctionHandoffSummary,
  resolveSanctionedAccountIdentity,
} from "../src/features/los/utils/sanction-handoff";
import { LosApprovalView } from "../src/features/los/components/LosApprovalView";
import type { DepositAccount } from "../src/features/deposits/savings/types/deposit-account.types";
import type { LoanAccount } from "../src/features/lms/loan-accounts/types/loan-account.types";
import type {
  LoanDisbursementPreviewResult,
  LoanDisbursementRow,
} from "../src/features/lms/disbursement/types/disbursement.types";
import type {
  LoanApplicationDetail,
  LoanApplicationRow,
  LoanApprovalAddResult,
  LoanApprovalRow,
} from "../src/features/los/types/los.types";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeLoanAccount(overrides: Partial<LoanAccount> = {}): LoanAccount {
  return {
    loanAccountId: 9,
    loanAccountNo: 5,
    refAccountNo: "LN-2026-00005",
    applicationId: 13,
    applicationNo: "LA-2026-00001",
    applicationDate: "2026-10-15",
    applAmount: 38000,
    applTenure: 12,
    repayDurationCd: 4,
    repayDurationDesc: "Monthly",
    loanCycle: 1,
    custTypeCd: 2,
    custTypeDesc: "Individual",
    custIdPrimary: 9046,
    primaryRefCode: "CUST-2026-0009",
    primaryName: "Asha Devi",
    primaryMobile: "9000000000",
    custIdJoint1: null,
    joint1Name: null,
    custIdJoint2: null,
    joint2Name: null,
    beneficiaryName: "Asha Devi",
    schemeId: 9,
    schemeCode: "LN-01",
    schemeName: "Group Loan",
    schemeRoiPercent: 18,
    sanction: null,
    loanDate: "2026-10-28",
    loanAmount: 38000,
    interestRate: 18,
    disbursedAmount: 0,
    undisbursedAmount: 38000,
    principalOutstanding: 0,
    disbursementCount: 0,
    finalDueDate: "2027-10-28",
    isDefaulter: false,
    isNpa: false,
    foId: 2,
    foCode: "FO-2",
    foName: "Anita",
    branchId: 2,
    branchCode: "BR-2",
    branchName: "Salt Lake",
    statusCd: 1,
    statusDesc: "Active",
    isActive: true,
    createdBy: 1,
    createdByName: "admin",
    createdOn: "2026-10-28",
    ...overrides,
  };
}

function makeDepositAccount(overrides: Partial<DepositAccount> = {}): DepositAccount {
  return {
    accountId: 501,
    applNo: "SB-APP-1",
    applDate: "2026-10-01",
    cbsAcNo: "SB-000501",
    refAcNo: "SB-2026-00501",
    custTypeCd: 2,
    custTypeDesc: "Individual",
    custIdPrimary: 9046,
    primaryRefCode: "CUST-2026-0009",
    primaryName: "Asha Devi",
    primaryMobile: "9000000000",
    custIdJoint1: null,
    joint1RefCode: "",
    joint1Name: "",
    custIdJoint2: null,
    joint2RefCode: "",
    joint2Name: "",
    holderName: "Asha Devi",
    depositTypeCd: 1,
    depositTypeDesc: "Savings",
    schemeId: 1,
    schemeCode: "SB-01",
    schemeName: "Regular Savings",
    schemeRoiPercent: 4,
    specialCatgCd: 1,
    specialCatgDesc: "Normal",
    opModeCd: 1,
    opModeDesc: "Single",
    nomRegd: false,
    nomineeCount: 0,
    signatoryCount: 1,
    accountNo: 501,
    fullAccountNo: "SB-2026-00501",
    prodTypeCd: 1,
    prodTypeDesc: "Savings",
    memberCount: 1,
    startDate: "2026-10-01",
    branchId: 2,
    branchCode: "BR-2",
    branchName: "Salt Lake",
    foId: 2,
    foCode: "FO-2",
    foName: "Anita",
    statusCd: 1,
    statusDesc: "Active",
    isActive: true,
    isClosed: false,
    closingDate: null,
    applStatusCd: 2,
    operationalStatusCd: 1,
    hasSavingsDetail: true,
    closingDateVerified: true,
    closingReason: null,
    availableBalance: 2500,
    currentBalance: 2500,
    createdBy: 1,
    createdByName: "admin",
    createdAt: "2026-10-01",
    openingDeposit: 500,
    sbRoi: 4,
    sbId: 1,
    td: null,
    ...overrides,
  };
}

describe("approval to disbursement handoff", () => {
  it("resolves verified loan_account_id and never substitutes application_id or batch_id", async () => {
    assert.equal(buildDisbursementHandoffHref(null), null);
    assert.equal(buildDisbursementHandoffHref(0), null);
    assert.equal(buildDisbursementHandoffHref(9), "/lms/disbursement?loan_account_id=9");

    const fromMissing = resolveSanctionedAccountIdentity({
      applicationId: 13,
      approvalResult: {
        loan_approval_id: 7,
        loan_application_id: 13,
        approval_status_cd: 1,
        approval_status: "Approved",
        sanctioned_amount: 38000,
        interest_rate: 18,
        loan_duration: 12,
        repay_schedule: "Monthly",
        first_due_date: null,
        approval_date: "28/10/2026",
        loan_account: null,
      } as unknown as LoanApprovalAddResult,
      applicationDetail: {
        application_id: 13,
        loan_account_id: null,
        loan_account_no: null,
      } as unknown as LoanApplicationDetail,
      lookedUpAccounts: [makeLoanAccount({ loanAccountId: 9, applicationId: 13 })],
    });
    assert.deepEqual(fromMissing, { loanAccountId: 9, loanAccountNo: "5" });

    // Batch resolution maps each batch member independently
    const row = {
      loan_approval_id: 1,
      loan_application_id: 101,
      application_no: "LA-101",
      member_name: "Member One",
      application_amount: 20000,
    } as LoanApprovalRow;

    const approvalRes = {
      loan_approval_id: 1,
      loan_application_id: 101,
      approval_status_cd: 1,
      sanctioned_amount: 20000,
      loan_account: { loan_account_id: 51, loan_account_no: "LN-051" },
    } as LoanApprovalAddResult;

    const handoff = await buildSanctionHandoffSummary({
      row,
      approvalResult: approvalRes,
      sanctionedAmount: 20000,
      fetchDetail: async () =>
        ({
          application_id: 101,
          application_no: "LA-101",
          member_name: "Member One",
          group_id: 7,
          batch_id: 40,
          loan_account_id: 51,
          loan_account_no: "LN-051",
        }) as unknown as LoanApplicationDetail,
      fetchAccountsByApp: async () => [],
      fetchGroupApplications: async () => [
        {
          application_id: 101,
          application_no: "LA-101",
          cust_id_primary: 1,
          member_name: "Member One",
          batch_id: 40,
          appl_amount: 20000,
          loan_account_id: 51,
          loan_account_no: "LN-051",
        } as unknown as LoanApplicationRow,
        {
          application_id: 102,
          application_no: "LA-102",
          cust_id_primary: 2,
          member_name: "Member Two",
          batch_id: 40,
          appl_amount: 25000,
          loan_account_id: 52,
          loan_account_no: "LN-052",
        } as unknown as LoanApplicationRow,
        {
          application_id: 103,
          application_no: "LA-103",
          cust_id_primary: 3,
          member_name: "Other Batch Member",
          batch_id: 99,
          appl_amount: 15000,
          loan_account_id: 53,
          loan_account_no: "LN-053",
        } as unknown as LoanApplicationRow,
      ],
      fetchAccountsByGroup: async () => [],
    });

    assert.equal(handoff.batchId, 40);
    assert.equal(handoff.batchMembers.length, 2);
    assert.equal(handoff.batchMembers[0]?.loanAccountId, 51);
    assert.equal(handoff.batchMembers[1]?.loanAccountId, 52);
  });
});

describe("disbursement preview reconciliation, payment modes, and BFF client", () => {
  it("reconciles paise accurately and flags discrepancies and duplicate charge keys", () => {
    const validPreview: LoanDisbursementPreviewResult = {
      loan_account_id: 9,
      loan_amount: 38000,
      disbursed_amount: 0,
      undisbursed_amount: 38000,
      pending_disbursements: 0,
      gross_amount: 20000,
      charge_deduction: 2553.6,
      other_deduction: 100,
      net_amount: 17346.4,
      will_be_final: false,
      charges: [
        {
          loan_charge_id: 20,
          charge_id: 3,
          charge_name: "Stamp Duty",
          deduct_during_cd: 2,
          deduct_during: "Before Sanction",
          source: "application",
          member_id: 9046,
          slab_id: null,
          charge_amount: 7.6,
          tax_amount: 0.01,
          waived_amount: 0,
          net_amount: 7.61,
        },
        {
          loan_charge_id: null,
          charge_id: 3,
          charge_name: "Processing Fee",
          deduct_during_cd: 4,
          deduct_during: "Before Disbursement",
          source: "slab",
          member_id: 9047,
          slab_id: 12,
          charge_amount: 2280,
          tax_amount: 273.6,
          waived_amount: 0,
          net_amount: 2553.6,
        },
      ],
    };

    const ok = reconcileDisbursementPreview(validPreview, {
      loanAccountId: 9,
      grossAmount: 20000,
      otherDeduction: 100,
    });
    assert.equal(ok.ok, true);
    assert.equal(reconcileDisbursementPreview({ ...validPreview, application_charges_total: 0, sanction_charges_total: 7.61, disbursement_charges_total: 2553.6, previously_collected_charges_total: 50 }).ok, true);
    assert.equal(reconcileDisbursementPreview({ ...validPreview, charge_deduction: 2561.21, net_amount: 17338.79 }).ok, false);

    // Same charge_id across two members/slabs still gets distinct React keys
    const key1 = getDisbursementChargeRowKey(validPreview.charges[0]!, 0);
    const key2 = getDisbursementChargeRowKey(validPreview.charges[1]!, 1);
    assert.notEqual(key1, key2);

    const mismatched = reconcileDisbursementPreview({
      ...validPreview,
      net_amount: 17500,
    });
    assert.equal(mismatched.ok, false);
    assert.ok(mismatched.errors.some((e) => e.includes("net disbursement")));

    const accountMismatch = reconcileDisbursementPreview(validPreview, {
      loanAccountId: 10,
    });
    assert.equal(accountMismatch.ok, false);
  });

  it("enforces supported modes 1/3/4, strict borrower SB eligibility, and date boundaries", () => {
    const filtered = filterSupportedDisbursementModes([
      { value: "1", label: "Cash" },
      { value: "2", label: "Bank cheque" },
      { value: "3", label: "Bank transfer" },
      { value: "4", label: "S/B account" },
      { value: "5", label: "Adjustment" },
    ]);
    assert.deepEqual(
      filtered.map((m) => m.value),
      ["1", "3", "4"],
    );

    assert.equal(isEligibleBorrowerSavingsAccount(makeDepositAccount(), 9046), true);
    assert.equal(
      isEligibleBorrowerSavingsAccount(makeDepositAccount({ custIdPrimary: 9999 }), 9046),
      false,
    );
    assert.equal(
      isEligibleBorrowerSavingsAccount(makeDepositAccount({ depositTypeCd: 2 }), 9046),
      false,
    );
    assert.equal(
      isEligibleBorrowerSavingsAccount(makeDepositAccount({ statusCd: 2 }), 9046),
      false,
    );
    assert.equal(
      isEligibleBorrowerSavingsAccount(makeDepositAccount({ isActive: false }), 9046),
      false,
    );
    assert.equal(
      isEligibleBorrowerSavingsAccount(makeDepositAccount({ isClosed: true }), 9046),
      false,
    );

    assert.equal(
      validateDisbursementDateBounds({
        disbursementDateIso: "2026-10-30",
        businessDateIso: "2026-10-29",
        loanDate: "28/10/2026",
      }),
      "future",
    );
    assert.equal(
      validateDisbursementDateBounds({
        disbursementDateIso: "2026-10-27",
        businessDateIso: "2026-10-29",
        loanDate: "28/10/2026",
      }),
      "beforeLoanDate",
    );
    assert.equal(
      validateDisbursementDateBounds({
        disbursementDateIso: "2026-10-28",
        businessDateIso: "2026-10-29",
        loanDate: "28/10/2026",
        previousTrancheDate: "29/10/2026",
      }),
      "beforePreviousTranche",
    );
    assert.equal(
      validateDisbursementDateBounds({
        disbursementDateIso: "2026-10-29",
        businessDateIso: "2026-10-29",
        loanDate: "28/10/2026",
        previousTrancheDate: "28/10/2026",
      }),
      null,
    );
  });

  it("sends ISO disbursement dates, forwards AbortSignal, and handles approve/reject", async () => {
    const calls: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      calls.push({ url, method, body });

      if (url.includes("/api/lms/disbursements/preview")) {
        return jsonResponse({
          success: true,
          data: {
            loan_account_id: 9,
            loan_amount: 38000,
            disbursed_amount: 0,
            undisbursed_amount: 38000,
            pending_disbursements: 0,
            gross_amount: 20000,
            charge_deduction: 0,
            other_deduction: 0,
            net_amount: 20000,
            will_be_final: false,
            charges: [],
          },
        });
      }
      if (url.includes("/api/lms/disbursements/approve")) {
        return jsonResponse({
          success: true,
          data: {
            disbursement_id: 7,
            approval_status: body?.approve === false ? "rejected" : "Approved",
            voucher_no: body?.approve === false ? null : "DV-007",
            savings_transaction:
              body?.approve === false
                ? null
                : {
                    trans_id: 88,
                    trans_no: "ST-088",
                    status_cd: 2,
                    balance_after: 22500,
                    savings_voucher: { voucher_id: 99, voucher_no: "SV-099" },
                    message: "Credited",
                  },
          },
        });
      }
      if (method === "POST") {
        return jsonResponse({
          success: true,
          data: {
            disbursement_id: 7,
            disbursement_no: "DB-000007",
            approval_status: "Pending",
          },
        });
      }
      return jsonResponse({ success: true, data: { items: [], total: 0 } });
    }) as typeof fetch;

    await fetchDisbursements({ from_date: "2026-10-01", to_date: "2026-10-31", loan_account_id: 9 });
    assert.ok(calls[0]?.url.includes("from_date=01%2F10%2F2026"));
    assert.ok(calls[0]?.url.includes("to_date=31%2F10%2F2026"));

    await fetchDisbursementPreview({ loan_account_id: 9, gross_amount: 20000 });
    assert.ok(calls[1]?.url.includes("loan_account_id=9"));

    await submitDisbursementAdd({
      loan_account_id: 9,
      disbursement_date: "2026-10-28",
      gross_amount: 20000,
      other_deduction: 0,
      payment_mode_cd: 4,
      sb_account_id: 501,
      is_final: false,
      remarks: "First tranche",
    });
    assert.equal(calls[2]?.body?.disbursement_date, "2026-10-28");
    assert.equal("cheque_no" in (calls[2]?.body ?? {}), false);

    const approved = await submitDisbursementApprove({
      disbursement_id: 7,
      approve: true,
    });
    assert.equal(approved.savings_transaction?.savings_voucher?.voucher_no, "SV-099");

    const rejected = await submitDisbursementApprove({
      disbursement_id: 7,
      approve: false,
      remarks: "Incorrect tranche",
    });
    assert.equal(rejected.approval_status, "rejected");
  });
});

describe("repayment schedule mapping, reconciliation, CSV escaping, and LoanBook client", () => {
  it("flags missing/malformed numbers and status without defaulting silently to Upcoming/0", () => {
    const clean = mapLoanScheduleRow({
      schedule_id: 101,
      loan_account_id: 9,
      installment_no: 1,
      due_date: "28/11/2026",
      principal_due: 2913.84,
      interest_due: 570,
      total_due: 3483.84,
      principal_waived: 0,
      interest_waived: 0,
      advance_paid: 3483.84,
      principal_paid: 2913.84,
      interest_paid: 570,
      paid_amount: 3483.84,
      balance_due: 0,
      outs_principal: 35086.16,
      collection_id: 41,
      collection_trans_no: "LC-0000003",
      status: "Paid",
    });
    assert.equal(clean.status, "Paid");
    assert.equal(clean.hasMissingStatus, false);
    assert.equal(clean.malformedFields, undefined);

    const broken = mapLoanScheduleRow({
      schedule_id: 102,
      loan_account_id: 9,
      installment_no: 2,
      due_date: "28/12/2026",
      principal_due: "bad-num",
      interest_due: 570,
      total_due: 3483.84,
      status: "",
    });
    assert.equal(broken.status, "Unknown");
    assert.equal(broken.hasMissingStatus, true);
    assert.ok(broken.malformedFields?.includes("principal_due"));

    const reconBroken = reconcileRepaymentSchedule([clean, broken], {
      expectedLoanAccountId: 9,
      expectedTenure: 2,
    });
    assert.equal(reconBroken.ok, false);
    assert.ok(reconBroken.warnings.some((w) => w.includes("invalid numeric")));
    assert.ok(reconBroken.warnings.some((w) => w.includes("missing an authoritative")));
  });

  it("reconciles advance, waivers, partly-paid overdue, balloon schedules, and CSV injection escaping", () => {
    const row1 = mapLoanScheduleRow({
      schedule_id: 1,
      loan_account_id: 9,
      installment_no: 1,
      due_date: "28/11/2026",
      principal_due: 1000,
      interest_due: 200,
      total_due: 1200,
      principal_waived: 50,
      interest_waived: 0,
      advance_paid: 1150,
      principal_paid: 950,
      interest_paid: 200,
      paid_amount: 1150,
      balance_due: 0,
      outs_principal: 4000,
      status: "Paid",
    });
    const row2 = mapLoanScheduleRow({
      schedule_id: 2,
      loan_account_id: 9,
      installment_no: 2,
      due_date: "28/12/2026",
      principal_due: 1000,
      interest_due: 180,
      total_due: 1180,
      principal_waived: 0,
      interest_waived: 0,
      advance_paid: 0,
      principal_paid: 400,
      interest_paid: 180,
      paid_amount: 580,
      balance_due: 600,
      outs_principal: 3600,
      status: "Partly Paid",
    });
    const row3 = mapLoanScheduleRow({
      schedule_id: 3,
      loan_account_id: 9,
      installment_no: 3,
      due_date: "28/01/2027",
      principal_due: 1000,
      interest_due: 150,
      total_due: 1150,
      principal_waived: 0,
      interest_waived: 0,
      advance_paid: 0,
      principal_paid: 0,
      interest_paid: 0,
      paid_amount: 0,
      balance_due: 1150,
      outs_principal: 3600,
      status: "Approval Pending",
    });

    const summary = reconcileRepaymentSchedule([row1, row2, row3], {
      expectedLoanAccountId: 9,
      expectedTenure: 3,
    });
    assert.equal(summary.ok, true);
    assert.equal(summary.totals.overdueBalanceDue, 600);
    assert.equal(summary.totals.advancePaid, 1150);
    assert.equal(summary.totals.paidAmount, 1730);

    // CSV formula escaping & numeric export without currency symbols
    assert.equal(escapeCsvCell("=CMD()"), "\"'=CMD()\"");
    const csv = buildRepaymentScheduleCsv([row1]);
    assert.ok(!csv.includes("₹"));
    assert.ok(csv.includes("1150.00"));
  });

  it("queries LoanScheduleList with as_on_date, LoanBookList, LoanAccountGet, and LoanMemberLedger", async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/api/lms/repayment-schedule")) {
        return jsonResponse({
          success: true,
          data: { items: [], asOn: "15/11/2026", loanAccountId: 9 },
        });
      }
      if (url.includes("/api/lms/loan-book")) {
        return jsonResponse({
          success: true,
          data: {
            items: [],
            total: 0,
            summary: {
              total_count: 1,
              active_count: 1,
              total_outstanding: 35086.16,
              total_overdue: 0,
              par_count: 0,
              par_amount: 0,
              npa_count: 0,
              npa_amount: 0,
              current_count: 1,
              closed_count: 0,
            },
          },
        });
      }
      if (url.includes("/api/lms/loan-accounts/detail")) {
        return jsonResponse({ success: true, data: { loan_account_id: 9, loan_account_no: "LN-05" } });
      }
      if (url.includes("/api/lms/member-ledger")) {
        return jsonResponse({
          success: true,
          data: { opening_balance: 0, entries: [], closing_balance: 17086.16 },
        });
      }
      return jsonResponse({ success: true, data: {} });
    }) as typeof fetch;

    await fetchRepaymentSchedule({ loanAccountId: 9, asOn: "2026-11-15" });
    await fetchLoanBook({ bucket: "par", as_on_date: "2026-11-15" });
    await fetchLoanAccountDetail(9, "2026-11-15");
    await fetchLoanMemberLedger({
      loan_account_id: 9,
      from_date: "2026-10-01",
      to_date: "2026-10-31",
    });

    assert.ok(requestedUrls[0]?.includes("/api/lms/repayment-schedule?loan_account_id=9&as_on_date=15%2F11%2F2026"));
    assert.ok(requestedUrls[1]?.includes("/api/lms/loan-book"));
    assert.ok(!requestedUrls[1]?.includes("LoanAccountList"));
    assert.ok(requestedUrls[2]?.includes("/api/lms/loan-accounts/detail?loan_account_id=9"));
    assert.ok(requestedUrls[3]?.includes("from_date=01%2F10%2F2026"));
  });
});

describe("connected multi-locale Prompt 4 UI renders (en, bn, hi, or)", () => {
  it("renders approval, disbursement, schedule, loan book, and ledger views cleanly across all 4 locales", () => {
    const sampleDisbursement: LoanDisbursementRow = {
      disbursement_id: 7,
      disbursement_no: "DB-000007",
      loan_account_id: 9,
      loan_account_no: "LN-2026-00005",
      application_id: 13,
      application_no: "LA-2026-00001",
      cust_type_cd: 2,
      member_id: 9046,
      member_name: "Asha Devi",
      group_id: null,
      group_name: null,
      disbursement_date: "28/10/2026",
      gross_amount: 20000,
      charge_deduction: 0,
      other_deduction: 0,
      net_amount: 20000,
      payment_mode_cd: 3,
      payment_mode: "Bank transfer",
      reference_no: "UTR123456",
      cheque_no: null,
      sb_account_id: null,
      sb_account_no: null,
      is_final: false,
      status: "Draft",
      approval_status: "Pending",
      voucher_id: null,
      voucher_no: null,
      voucher_note: null,
      approved_by: null,
      approved_by_name: null,
      remarks: null,
      branch_id: 2,
      branch_name: "Salt Lake",
      created_by: 1,
      created_by_name: "admin",
      created_on: "28/10/2026",
    };

    for (const locale of ["en", "bn", "hi", "or"] as const) {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) as Record<string, unknown>;
      const wrap = (node: ReactNode) =>
        renderToStaticMarkup(
          <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
            {node}
          </NextIntlClientProvider>,
        );

      assert.ok(wrap(<LosApprovalView isHead={true} />).length > 0);
      assert.ok(wrap(<LmsDisbursementView isHead={true} />).length > 0);
      // Portal modals return empty SSR markup outside browser document
      assert.equal(
        typeof wrap(
          <LmsDisbursementDetailModal
            disbursement={sampleDisbursement}
            open={true}
            onClose={() => undefined}
          />,
        ),
        "string",
      );
      assert.equal(
        typeof wrap(
          <LmsDisbursementApproveModal
            disbursement={sampleDisbursement}
            open={true}
            onClose={() => undefined}
            onSuccess={() => undefined}
          />,
        ),
        "string",
      );
      assert.ok(wrap(<LmsRepaymentScheduleView />).length > 0);
      assert.ok(wrap(<LmsLoanBookView isHead={true} />).length > 0);
      assert.ok(wrap(<LmsMemberLedgerView initialLoanAccountId={9} />).length > 0);
    }
  });
});
