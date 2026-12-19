import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import {
  PAY_MODE_ADJUSTMENT,
  PAY_MODE_BANK_TRANSFER,
  PAY_MODE_CASH,
  PAY_MODE_SB_ACCOUNT,
} from "@/features/los/los-disbursement.constants";
import {
  canMemberActAsGuarantor,
  emptyDisbursementDraft,
  emptyHouseholdDraft,
  validateDisbursementDraft,
  validateHouseholdComposition,
  validateJointHolderSet,
} from "@/features/los/applications/schemas/loan-application.schema";
import {
  computeHouseholdSummary,
  computeMemberLoanHistorySummary,
  getRepaymentFrequencyMeta,
  maskAccountNumber,
  resolveApplicableSlab,
} from "@/features/los/applications/utils/loan-calculations";
import {
  buildGroupBulkAddPayload,
  buildIndividualAddPayload,
  buildPaymentFieldsPayload,
  computeGroupAggregateTotals,
} from "@/features/los/applications/utils/loan-application-payload";

function makeSlab(overrides: Partial<LoanSchemeSlab> = {}): LoanSchemeSlab {
  return {
    id: 1,
    schemeId: 10,
    schemeCode: "JLG-M",
    schemeName: "Micro Enterprise Monthly",
    repayScheduleCd: 4,
    repayScheduleDesc: "Monthly",
    schemeIsActive: true,
    minAmount: 5000,
    maxAmount: 50000,
    roi: 18,
    maxDuration: 24,
    amtPer1000: null,
    effectFrom: "2026-01-01",
    isActive: true,
    createdBy: 1,
    createdAt: "2026-01-01",
    ...overrides,
  };
}

describe("LOS Loan Application ROI Slab Resolution & Precedence", () => {
  it("picks the latest effective active slab covering amount and date", () => {
    const older = makeSlab({ id: 1, roi: 20, effectFrom: "2025-01-01" });
    const newer = makeSlab({ id: 2, roi: 16, effectFrom: "2026-02-01" });
    const future = makeSlab({ id: 3, roi: 14, effectFrom: "2027-01-01" });

    const res = resolveApplicableSlab(
      [older, newer, future],
      10,
      25000,
      "2026-03-15",
    );
    assert.equal(res.status, "resolved");
    assert.equal(res.slab?.id, 2);
    assert.equal(res.slab?.roi, 16);
  });

  it("detects missing active slabs and overlapping ambiguous slabs on same date", () => {
    const s1 = makeSlab({ id: 1, minAmount: 5000, maxAmount: 30000, effectFrom: "2026-01-01" });
    const s2 = makeSlab({ id: 2, minAmount: 20000, maxAmount: 50000, effectFrom: "2026-01-01" });

    const amb = resolveApplicableSlab([s1, s2], 10, 25000, "2026-06-01");
    assert.equal(amb.status, "ambiguous");
    assert.equal(amb.slab, null);

    const missing = resolveApplicableSlab([s1], 10, 40000, "2026-06-01");
    assert.equal(missing.status, "missing");
    assert.equal(missing.slab, null);
    const lower = makeSlab({ id: 11, minAmount: 1000, maxAmount: 10000 });
    const upper = makeSlab({ id: 12, minAmount: 10001, maxAmount: 25000 });
    assert.equal(resolveApplicableSlab([lower, upper], 10, 10000.5, "2026-06-01").status, "missing");
  });
});

describe("LOS Joint Holder, Guarantor, Household & Loan Cycle Rules", () => {
  it("prevents duplicate joint holders and excludes primary + joint from guarantors", () => {
    const jErr1 = validateJointHolderSet(100, 100, 200);
    assert.equal(jErr1.joint1, "jointSameAsPrimary");

    const jErr2 = validateJointHolderSet(100, 200, 200);
    assert.equal(jErr2.joint2, "jointDuplicate");

    assert.equal(canMemberActAsGuarantor(100, 100, 200, 300), false);
    assert.equal(canMemberActAsGuarantor(200, 100, 200, 300), false);
    assert.equal(canMemberActAsGuarantor(400, 100, 200, 300), true);
  });

  it("computes blank household defaults as null and detects negative disposable income", () => {
    const blank = computeHouseholdSummary(emptyHouseholdDraft(), 2000);
    assert.equal(blank.monthlyIncome, null);
    assert.equal(blank.remainingDisposableIncome, null);

    const compErrs = validateHouseholdComposition({
      ...emptyHouseholdDraft(),
      totalFamilyMembers: "3",
      earningMembers: "2",
      dependentMembers: "2",
    });
    assert.equal(compErrs.dependentMembers, "familyCountMismatch");

    const negative = computeHouseholdSummary(
      {
        ...emptyHouseholdDraft(),
        applicantIncome: "8000",
        foodExpense: "6000",
        externalMonthlyObligation: "1500",
      },
      2000,
    );
    assert.equal(negative.monthlyIncome, 8000);
    assert.equal(negative.remainingDisposableIncome, -1500);
    assert.equal(negative.foirPercent, 43.75); // (1500+2000)/8000 = 43.75%
  });

  it("computes loan cycle from historical loans without double-counting edited app", () => {
    const mockM360 = {
      loans: [
        {
          loanAccountId: 1,
          loanAccountNo: "LN-01",
          applicationNo: "AP-01",
          schemeName: "Micro",
          borrowerRole: "primary",
          groupName: "",
          loanDate: "2025-01-01",
          loanAmount: 10000,
          disbursedAmount: 10000,
          outstanding: 0,
          overdueAmount: 0,
          overdueDays: 0,
          nextDueDate: "",
          nextDueAmount: null,
          statusCd: 2,
          statusDesc: "Closed",
          isClosed: true,
          isNpa: false,
        },
        {
          loanAccountId: 2,
          loanAccountNo: "LN-02",
          applicationNo: "AP-02",
          schemeName: "Micro",
          borrowerRole: "primary",
          groupName: "",
          loanDate: "2026-01-01",
          loanAmount: 20000,
          disbursedAmount: 20000,
          outstanding: 12300,
          overdueAmount: 1500,
          overdueDays: 12,
          nextDueDate: "2026-05-01",
          nextDueAmount: 2000,
          statusCd: 1,
          statusDesc: "Active",
          isClosed: false,
          isNpa: false,
        },
      ],
      applications: [
        {
          applicationId: 77,
          applicationNo: "AP-77",
          applicationDate: "2026-04-01",
          schemeName: "Micro",
          amount: 25000,
          statusDesc: "Submitted",
        },
        {
          applicationId: 78,
          applicationNo: "AP-78",
          applicationDate: "2026-04-02",
          schemeName: "Micro",
          amount: 15000,
          statusDesc: "Resubmission",
        },
      ],
    } as unknown as Member360;

    const cycleRes = computeMemberLoanHistorySummary(mockM360, {
      editingApplicationId: 77,
    });
    assert.equal(cycleRes.loanCycle, 3);
    assert.equal(cycleRes.isFirstLoan, false);
    assert.equal(cycleRes.totalOverdue, 1500);
    assert.equal(cycleRes.pendingApplications.length, 1);
    assert.equal(cycleRes.pendingApplications[0]!.applicationId, 78);
  });
});

describe("LOS Disbursement Validation, Payloads & Group Totals", () => {
  it("validates IFSC, bank account mismatch, S/B requirement, and masks account numbers", () => {
    const bankErr = validateDisbursementDraft({
      ...emptyDisbursementDraft(),
      paymentModeCd: String(PAY_MODE_BANK_TRANSFER),
      beneficiaryName: "Asha",
      bankAccountNo: "1234567890",
      confirmAccountNo: "1234567899",
      ifscCode: "BAD",
    });
    assert.equal(bankErr.confirmAccountNo, "accountMismatch");
    assert.equal(bankErr.ifscCode, "ifscInvalid");

    const sbErr = validateDisbursementDraft(
      {
        ...emptyDisbursementDraft(),
        paymentModeCd: String(PAY_MODE_SB_ACCOUNT),
      },
      { requireSbAccountSelection: true },
    );
    assert.equal(sbErr.sbAccountId, "sbRequired");
    assert.equal(maskAccountNumber("123456789012"), "••••••••9012");
  });

  it("clears irrelevant payment fields and separates Weekly vs Monthly group installment totals", () => {
    const cashPayload = buildPaymentFieldsPayload({
      ...emptyDisbursementDraft(),
      paymentModeCd: String(PAY_MODE_CASH),
      bankAccountNo: "9999999999",
      ifscCode: "SBIN0001234",
      receiverName: "Rina",
    });
    assert.equal(cashPayload.bank_account_no, undefined);
    assert.equal(cashPayload.beneficiary_name, undefined);

    assert.throws(() => buildPaymentFieldsPayload({
      ...emptyDisbursementDraft(),
      paymentModeCd: String(PAY_MODE_ADJUSTMENT),
      adjustmentRef: "OLD-LN-55",
    }));

    const ind = buildIndividualAddPayload({
      applicationDate: "2026-04-10",
      custTypeCd: 2,
      custIdPrimary: 11,
      custIdJoint1: 12,
      custIdJoint2: null,
      schemeId: 10,
      purposeId: 5,
      applAmount: 20000,
      applTenure: 12,
      repayDurationCd: 4,
      foId: 3,
      branchId: 1,
      remarks: "Test",
      disbursement: emptyDisbursementDraft(),
    });
    assert.equal(ind.cust_id_joint1, 12);
    assert.equal(ind.purpose_id, 5);

    const bulk = buildGroupBulkAddPayload({
      applicationDate: "2026-04-10",
      groupId: 9,
      centerId: 2,
      schemeId: 10,
      purposeId: null,
      applTenure: 12,
      repayDurationCd: 4,
      foId: 3,
      branchId: 1,
      remarks: "",
      disbursement: emptyDisbursementDraft(),
      members: [
        {
          customerId: 21,
          memberCode: "M21",
          memberName: "Maya",
          mobileNo: null,
          branchId: 1,
          branchName: "B1",
          centerId: 2,
          centerName: "C1",
          kycVerifiedCount: 1,
          kycCount: 1,
          loanPurpose: "Tailoring",
          requestedAmount: "15000",
          household: {
            ...emptyHouseholdDraft(),
            applicantIncome: "14000",
            foodExpense: "5000",
          },
        },
      ],
    });
    assert.equal(bulk.members[0]!.loan_purpose, "Tailoring");
    assert.equal(bulk.members[0]!.monthly_income, 14000);

    const serverQuote = (schedule: number, label: string) => ({
      source: "authoritative" as const, principal: 10000, roiPercent: 12,
      calculationMethod: "unavailable" as const, calculationMethodLabel: "Server",
      tenure: 12, installmentCount: 12, frequency: getRepaymentFrequencyMeta(schedule, label),
      installmentAmount: 100, monthlyEquivalentInstallment: null, totalInterestPayable: 200,
      totalRepaymentAmount: 10200, applicableChargesTotal: 0, upfrontDeductionsTotal: 0,
      estimatedNetDisbursement: 10000, proposedDisbursementDate: "?", firstInstallmentDate: "?",
      estimatedMaturityDate: "?", aprPercent: null, schedulePreview: [],
    });
    const mQuote = serverQuote(3, "Monthly");
    const wQuote = serverQuote(2, "Weekly");
    const totals = computeGroupAggregateTotals([
      { requestedAmount: 12000, quotation: mQuote },
      { requestedAmount: 10000, quotation: wQuote },
    ]);
    assert.equal(totals.totalRequestedAmount, 22000);
    // Distinct frequency buckets prevent mixing Weekly & Monthly into a single figure!
    assert.equal(totals.installmentsByFrequency.length, 2);
  });
});
