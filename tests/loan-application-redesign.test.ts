import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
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
  addIsoDateStep,
  calculateLoanQuotation,
  computeHouseholdSummary,
  computeMemberLoanHistorySummary,
  getRepaymentFrequencyMeta,
  maskAccountNumber,
  parseRupeesToPaise,
  resolveApplicableSlab,
} from "@/features/los/applications/utils/loan-calculations";
import {
  buildGroupBulkAddPayload,
  buildIndividualAddPayload,
  buildPaymentFieldsPayload,
  computeGroupAggregateTotals,
} from "@/features/los/applications/utils/loan-application-payload";

function makeScheme(overrides: Partial<LoanSchemeSetup> = {}): LoanSchemeSetup {
  return {
    id: 10,
    schemeCode: "JLG-M",
    schemeName: "Micro Enterprise Monthly",
    productTypeCd: 1,
    productTypeDesc: "Term Loan",
    repayTypeCd: 2,
    repayTypeDesc: "EMI",
    roiPercent: 18,
    inttTypeCd: 2,
    inttTypeDesc: "Reducing Balance",
    repayScheduleCd: 4,
    repayScheduleDesc: "Monthly",
    isInttCapitalisation: false,
    capitalisationOnCd: null,
    capitalisationOnDesc: "",
    isIncentive: false,
    incentiveDay: null,
    incentiveRate: null,
    isOverdue: true,
    repayGraceDays: 3,
    overdueOnCd: 1,
    overdueOnDesc: "Principal",
    overdurRate: 2,
    isNpa: true,
    npaAfterDays: 90,
    isMortgageReqd: false,
    isGuarantorReqd: false,
    loanLedger: 1,
    loanLedgerCode: "101",
    loanLedgerName: "Loan",
    inttLedger: 2,
    inttLedgerCode: "201",
    inttLedgerName: "Interest",
    odinttLedger: 3,
    odinttLedgerCode: "301",
    odinttLedgerName: "Overdue",
    fieldCollAllow: true,
    isActive: true,
    createdBy: 1,
    createdAt: "2026-01-01",
    updatedBy: null,
    updatedAt: null,
    ...overrides,
  };
}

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
  });
});

describe("LOS Financial Quotation Engine", () => {
  it("computes reducing balance EMI with exact final-installment reconciliation", () => {
    const scheme = makeScheme();
    const slab = makeSlab({ roi: 18 });
    const quote = calculateLoanQuotation({
      principal: 30000,
      roiPercent: 18,
      tenure: 12,
      scheme,
      slab,
      applicationDate: "2026-01-31",
      upfrontDeductionsTotal: 500,
      applicableChargesTotal: 500,
    });
    assert.ok(quote);
    assert.equal(quote.calculationMethod, "reducing_balance");
    assert.equal(quote.schedulePreview.length, 12);
    assert.equal(quote.firstInstallmentDate, "2026-02-28"); // clamps Jan 31 cleanly
    assert.equal(quote.estimatedNetDisbursement, 29500);

    const sumPrincipal = quote.schedulePreview.reduce(
      (sum, row) => sum + parseRupeesToPaise(row.principalDue),
      BigInt(0),
    );
    assert.equal(sumPrincipal, parseRupeesToPaise(30000));
  });

  it("computes flat-rate and zero-interest schemes cleanly without rounding drift", () => {
    const flatScheme = makeScheme({ inttTypeCd: 1, inttTypeDesc: "Flat Rate", repayTypeCd: 1 });
    const flatQuote = calculateLoanQuotation({
      principal: 24000,
      roiPercent: 10,
      tenure: 12,
      scheme: flatScheme,
      slab: makeSlab({ roi: 10 }),
      applicationDate: "2026-04-01",
    });
    assert.ok(flatQuote);
    assert.equal(flatQuote.calculationMethod, "flat");
    assert.equal(flatQuote.totalInterestPayable, 2400);
    assert.equal(flatQuote.totalRepaymentAmount, 26400);

    const zeroQuote = calculateLoanQuotation({
      principal: 10000,
      roiPercent: 0,
      tenure: 3,
      scheme: flatScheme,
      slab: makeSlab({ roi: 0 }),
      applicationDate: "2026-04-01",
    });
    assert.ok(zeroQuote);
    assert.equal(zeroQuote.calculationMethod, "zero_interest");
    assert.equal(zeroQuote.totalInterestPayable, 0);
    assert.equal(zeroQuote.totalRepaymentAmount, 10000);
    const totalSched = zeroQuote.schedulePreview.reduce(
      (s, r) => s + parseRupeesToPaise(r.installmentAmount),
      BigInt(0),
    );
    assert.equal(totalSched, parseRupeesToPaise(10000));
  });

  it("uses verified slab amtPer1000 chart when provided and handles ISO step dates", () => {
    const weeklyMeta = getRepaymentFrequencyMeta(2, "Weekly");
    assert.equal(weeklyMeta.periodsPerYear, 52);
    assert.equal(addIsoDateStep("2026-01-01", weeklyMeta, 2), "2026-01-15");

    const quote = calculateLoanQuotation({
      principal: 15000,
      roiPercent: 18,
      tenure: 10,
      scheme: makeScheme({ repayScheduleCd: 2, repayScheduleDesc: "Weekly" }),
      slab: makeSlab({ amtPer1000: 108 }),
      applicationDate: "2026-01-01",
    });
    assert.ok(quote);
    assert.equal(quote.calculationMethod, "amt_per_1000");
    assert.equal(quote.installmentAmount, 1620); // 15 * 108
    assert.equal(quote.totalRepaymentAmount, 16200);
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
    assert.equal(cashPayload.beneficiary_name, "Rina");

    const adjPayload = buildPaymentFieldsPayload({
      ...emptyDisbursementDraft(),
      paymentModeCd: String(PAY_MODE_ADJUSTMENT),
      adjustmentRef: "OLD-LN-55",
    });
    assert.equal(adjPayload.adjustment_ref, "OLD-LN-55");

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

    const mQuote = calculateLoanQuotation({
      principal: 12000,
      roiPercent: 12,
      tenure: 12,
      scheme: makeScheme({ repayScheduleCd: 4, repayScheduleDesc: "Monthly" }),
      slab: makeSlab({ roi: 12 }),
      applicationDate: "2026-04-01",
    });
    const wQuote = calculateLoanQuotation({
      principal: 10000,
      roiPercent: 12,
      tenure: 52,
      scheme: makeScheme({ repayScheduleCd: 2, repayScheduleDesc: "Weekly" }),
      slab: makeSlab({ roi: 12, repayScheduleCd: 2, repayScheduleDesc: "Weekly" }),
      applicationDate: "2026-04-01",
    });
    const totals = computeGroupAggregateTotals([
      { requestedAmount: 12000, quotation: mQuote },
      { requestedAmount: 10000, quotation: wQuote },
    ]);
    assert.equal(totals.totalRequestedAmount, 22000);
    // Distinct frequency buckets prevent mixing Weekly & Monthly into a single figure!
    assert.equal(totals.installmentsByFrequency.length, 2);
  });
});
