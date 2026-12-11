import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  emptyTermDraft,
  fullTermInstallments,
  termIssues,
  toTermInput,
} from "@/features/deposits/savings/term-draft";
import {
  ageOn,
  holderPreview,
  isOpModeAllowed,
  isSpecialAllowed,
  jointVisibility,
  toCreateInput,
  toEditInput,
} from "@/features/deposits/savings/deposit-account.rules";
import {
  CUST_TYPE_GROUP,
  CUST_TYPE_INDIVIDUAL,
  OP_MODE_ANY,
  OP_MODE_JOINTLY,
  OP_MODE_SINGLE,
  PAYMENT_MODE_BANK_TRANSFER,
  PAYMENT_MODE_CASH,
  PAYMENT_MODE_SB_ACCOUNT,
  SPECIAL_SENIOR,
  TD_PROD_DAILY,
  TD_PROD_RECURRING,
} from "@/features/deposits/savings/deposit-account.constants";
import {
  calculationTermCode,
  estimateMaturityAmount,
} from "@/features/legacy-opening/term-deposit.form";
import {
  computeTrialBalanceSummary,
  defaultBalanceType,
  isRowDirty,
  type EditableLedgerRow,
} from "@/features/legacy-opening/general-ledger-opening.utils";
import {
  buildDepositSubmissionPayload,
  emptyState,
  stepForField,
} from "@/features/deposits/savings/utils/deposit-account-payload";
import {
  cents,
  moneyAmount,
  validateSavingsTransactionFields,
} from "@/features/deposits/savings-transaction/utils/savings-transaction-rules";
import {
  canVerifyKycDocument,
  daysUntil,
  mergeKycCounts,
  parseDateValue,
  tabStatus,
} from "@/features/customer-kyc/utils/customer-kyc-utils";

describe("Deposit & FD financial calculation characterization tests", () => {
  it("computes exact BigInt maturity amount and rounding", () => {
    assert.equal(calculationTermCode("Months"), "3");
    assert.equal(calculationTermCode("year"), "4");
    assert.equal(estimateMaturityAmount("10000", "7.5", "12", "3"), "10750.00");
    assert.equal(estimateMaturityAmount("1000.00", "6", "365", "1"), "1060.00");
    assert.equal(estimateMaturityAmount("10000", "101", "12", "3"), "");
  });

  it("computes fullTermInstallments for Recurring and Daily deposits including leap years", () => {
    const rd = { periodYy: "1", periodMm: "6", periodDd: "0" };
    assert.equal(fullTermInstallments(rd, TD_PROD_RECURRING, "2026-01-01"), 18);

    const dailyDaysOnly = { periodYy: "0", periodMm: "0", periodDd: "90" };
    assert.equal(fullTermInstallments(dailyDaysOnly, TD_PROD_DAILY, "2026-01-01"), 90);

    // 2024 is a leap year: 2024-02-01 + 1 year = 2025-02-01 -> 366 days
    const dailyLeapYear = { periodYy: "1", periodMm: "0", periodDd: "0" };
    assert.equal(fullTermInstallments(dailyLeapYear, TD_PROD_DAILY, "2024-02-01"), 366);
    assert.equal(fullTermInstallments(dailyLeapYear, 3, "2024-02-01"), null);
  });

  it("validates termIssues for start dates, recurring whole months, UTR, and SB debit", () => {
    const base = {
      ...emptyTermDraft(),
      startDate: "2025-01-10",
      startTouched: true,
      periodYy: "1",
      periodMm: "0",
      periodDd: "5",
      instAmount: "5000",
      paymentModeCd: String(PAYMENT_MODE_BANK_TRANSFER),
      utrNo: "!bad",
    };
    const rdIssues = termIssues(base, "2025-01-10", TD_PROD_RECURRING, "2025-01-01");
    assert.equal(rdIssues.tdPeriod, "periodWholeMonths");
    assert.equal(rdIssues.tdUtrNo, "utr");

    const sbDebitIssues = termIssues(
      {
        ...base,
        periodDd: "0",
        paymentModeCd: String(PAYMENT_MODE_SB_ACCOUNT),
        sbDebitAcId: "",
      },
      "2025-01-10",
      3,
      "2025-01-01",
    );
    assert.equal(sbDebitIssues.tdSbDebitAcId, "sbDebit");
  });

  it("preserves toTermInput, toCreateInput, and toEditInput submission payloads", () => {
    const tdInput = toTermInput(
      {
        ...emptyTermDraft(),
        startDate: "2025-01-10",
        startTouched: true,
        refAcNo: " ref01 ",
        periodYy: "2",
        periodMm: "0",
        periodDd: "0",
        instAmount: "2500",
        instNo: "24",
        paymentModeCd: String(PAYMENT_MODE_CASH),
        remarks: " Initial ",
      },
      TD_PROD_RECURRING,
    );
    assert.equal(tdInput.refAcNo, "REF01");
    assert.equal(tdInput.instNo, 24);
    assert.equal(tdInput.remarks, "Initial");

    const createPayload = toCreateInput({
      applDate: "2025-01-10",
      prodTypeCd: 1,
      schemeId: 12,
      custTypeCd: CUST_TYPE_INDIVIDUAL,
      custIdPrimary: 101,
      opModeCd: OP_MODE_JOINTLY,
      applNo: " app001 ",
      specialCatgCd: 1,
      custIdJoint1: 102,
      custIdJoint2: null,
      holderName: "Custom Holder",
      holderNameManual: false,
      nomRegd: true,
      foId: 5,
      branchId: 2,
      statusCd: 1,
      sb: {
        accountNo: 42,
        refAcNo: "REF001",
        cbsAcNo: null,
        openingDeposit: 1000,
        paymentModeCd: PAYMENT_MODE_CASH,
        utrNo: null,
        remarks: null,
      },
    });
    assert.equal(createPayload.applNo, "APP001");
    assert.equal(createPayload.holderName, null);
    assert.equal(createPayload.custIdJoint1, 102);

    const editPayload = toEditInput(
      {
        accountId: 77,
        applDate: "2025-01-10",
        schemeId: 12,
        prodTypeCd: 1,
        custTypeCd: CUST_TYPE_INDIVIDUAL,
        custIdPrimary: 101,
        opModeCd: OP_MODE_SINGLE,
        applNo: "APP001",
        specialCatgCd: 1,
        custIdJoint1: null,
        custIdJoint2: null,
        holderName: "Asha",
        nomRegd: true,
        foId: 5,
        branchId: 2,
        startDate: "2025-01-10",
        accountNo: 42,
        refAcNo: "REF001",
        cbsAcNo: null,
        sbRoi: 4,
        openingDeposit: 1000,
      } as never,
      {
        applDate: "2025-01-10",
        prodTypeCd: 1,
        schemeId: 12,
        custTypeCd: CUST_TYPE_INDIVIDUAL,
        custIdPrimary: 101,
        opModeCd: OP_MODE_SINGLE,
        applNo: "app001",
        specialCatgCd: 1,
        custIdJoint1: null,
        custIdJoint2: null,
        holderName: null,
        holderNameManual: false,
        nomRegd: true,
        foId: 9,
        branchId: 2,
        statusCd: 1,
      },
    );
    assert.deepEqual(editPayload, { accountId: 77, foId: 9 });
  });

  it("enforces customer eligibility, ageOn, holderPreview, and joint rules", () => {
    assert.equal(ageOn("1965-05-10", "2025-05-09"), 59);
    assert.equal(ageOn("1965-05-10", "2025-05-10"), 60);
    assert.equal(isSpecialAllowed(CUST_TYPE_INDIVIDUAL, SPECIAL_SENIOR, 59), false);
    assert.equal(isSpecialAllowed(CUST_TYPE_INDIVIDUAL, SPECIAL_SENIOR, 60), true);
    assert.equal(isOpModeAllowed(CUST_TYPE_GROUP, OP_MODE_ANY), false);
    assert.equal(isOpModeAllowed(CUST_TYPE_GROUP, OP_MODE_SINGLE), true);
    assert.deepEqual(jointVisibility(CUST_TYPE_INDIVIDUAL, OP_MODE_ANY), {
      joint1: true,
      joint2: true,
      joint2Required: true,
    });
    assert.equal(holderPreview("Asha", "Bina", ""), "Asha & Bina");
  });
});

describe("Opening Balance GL trial balance and draft row preservation", () => {
  it("computes full-dataset paise-exact debit/credit totals and default natures", () => {
    assert.equal(defaultBalanceType(null, "Current Liabilities"), "CR");
    assert.equal(defaultBalanceType("DR", "Current Liabilities"), "DR");
    assert.equal(defaultBalanceType(null, "Cash in Hand"), "DR");

    const summary = computeTrialBalanceSummary([
      { openBalance: "1000.10", balanceType: "DR" },
      { openBalance: "250.20", balanceType: "DR" },
      { openBalance: "1250.30", balanceType: "CR" },
    ]);
    assert.equal(summary.entered, 3);
    assert.equal(summary.total, 3);
    assert.equal(summary.debit, 1250.3);
    assert.equal(summary.credit, 1250.3);
    assert.equal(summary.diff, 0);
    assert.equal(summary.higherSide, null);
  });

  it("tracks dirty unsaved and modified saved ledger rows accurately", () => {
    const base: EditableLedgerRow = {
      rowKey: "new-1",
      savedId: null,
      ledgerId: 10,
      ledgerCode: "1001",
      ledgerName: "Cash",
      ledgerType: 1,
      mainhdId: 1,
      mainhdCode: "A",
      mainhdName: "Assets",
      categId: 1,
      categCode: "CA",
      categName: "Current Assets",
      categyType: "DR",
      subledgId: null,
      subledgCode: "",
      subledgName: "",
      openBalance: "",
      balanceType: "DR",
      savedSubledgId: null,
      savedBalance: "",
      savedBalanceType: "DR",
    };
    assert.equal(isRowDirty(base), false);
    assert.equal(isRowDirty({ ...base, openBalance: "500.00" }), true);

    const savedUnchanged: EditableLedgerRow = {
      ...base,
      rowKey: "saved-5",
      savedId: 5,
      openBalance: "500.00",
      savedBalance: "500.00",
    };
    assert.equal(isRowDirty(savedUnchanged), false);
    assert.equal(isRowDirty({ ...savedUnchanged, openBalance: "500" }), false);
    assert.equal(isRowDirty({ ...savedUnchanged, openBalance: "501.00" }), true);
    assert.equal(isRowDirty({ ...savedUnchanged, balanceType: "CR" }), true);
  });
});

describe("DepositAccount payload builder and step mapping", () => {
  it("preserves step mapping and create/edit submission payloads", () => {
    assert.equal(stepForField("custIdPrimary"), 2);
    assert.equal(stepForField("tdPeriod"), 4);
    assert.equal(stepForField("nominees"), 6);

    const form = {
      ...emptyState("2025-01-10"),
      applNo: "app-09",
      schemeId: "5",
      opModeCd: String(OP_MODE_SINGLE),
      nomRegd: false,
      sbStartDate: "2025-01-10",
      sbStartTouched: true,
      sbRoi: "4.5",
      sbRoiTouched: true,
      sbOpening: "1000",
      sbPaymentModeCd: String(PAYMENT_MODE_CASH),
      sbRemarks: "  clean remark ",
      customer: {
        id: 10,
        name: "Alice",
        refCode: "M010",
        mobile: "9999999999",
        branchId: 1,
        branchCode: "BR1",
        branchName: "Main",
        foId: 9,
        foCode: "FO9",
        foName: "Field Officer",
        anchorDate: null,
        dateOfBirth: "1990-01-01",
        kycPendingCount: 0,
      },
    };
    const result = buildDepositSubmissionPayload({
      mode: "create",
      account: null,
      form,
      isTerm: false,
      prodTypeCd: 1,
      effectiveBranchId: 1,
      activeQuote: null,
      switchingToSingle: false,
      nominees: [],
      deactivateIds: [],
      listedNomineesCount: 0,
      signatories: [],
      savedSignatoriesCount: 0,
      signatoryDeactivateIds: [],
    });
    const input = result.input as {
      schemeId: number;
      custIdPrimary: number;
      applNo: string;
      sb?: { openingDeposit?: number | null; remarks?: string | null };
    };
    assert.equal(input.schemeId, 5);
    assert.equal(input.custIdPrimary, 10);
    assert.equal(input.applNo, "APP-09");
    assert.equal(input.sb?.openingDeposit, 1000);
    assert.equal(input.sb?.remarks, "clean remark");
  });
});

describe("Savings Transaction financial rules and balance isolation", () => {
  const baseAccount = {
    accountId: 42,
    groupId: null,
    groupName: "",
    groupCode: "",
    fullAccountNo: "00010042",
    applNo: "AP042",
    holderName: "Alice",
    depositTypeCd: 1,
    depositTypeDesc: "Savings",
    schemeCode: "SB1",
    schemeName: "Regular SB",
    productDesc: "Savings",
    branchId: 1,
    branchName: "Main",
    statusCd: 1,
    statusDesc: "Active",
    currentBalance: 5000,
    availableBalance: 4500,
  };
  const baseBalance = {
    accountId: 42,
    currentBalance: 5000,
    availableBalance: 4500,
    pendingCount: 0,
    canDeposit: true,
    canWithdraw: true,
    withdrawableAmount: 4500,
    maxPartialWithdrawal: 4000,
    pendingWithdrawals: 0,
    depositRemaining: null,
    instAmount: null,
    maturityDate: null,
    startDate: "2025-01-01",
    minBalance: 500,
    vouchersMissing: 0,
    isClosed: false,
    statusCd: 1,
    statusDesc: "Active",
  };

  it("enforces stale balance rejection, partial withdrawal min-balance rule, and UTR checks", () => {
    assert.equal(moneyAmount("125.50"), 125.5);
    assert.equal(cents(125.5), 12550);

    const mismatched = validateSavingsTransactionFields({
      selected: baseAccount,
      balance: { ...baseBalance, accountId: 99 },
      transTypeCd: "1",
      amount: "100",
      mode: "CA",
      utrNo: "",
      transDate: "2025-02-01",
      effectDate: "2025-02-01",
      today: "2025-02-01",
    });
    assert.deepEqual(mismatched, { code: "balanceRequired" });

    const partialViolation = validateSavingsTransactionFields({
      selected: baseAccount,
      balance: baseBalance,
      transTypeCd: "2",
      amount: "4200",
      mode: "CA",
      utrNo: "",
      transDate: "2025-02-01",
      effectDate: "2025-02-01",
      today: "2025-02-01",
    });
    assert.deepEqual(partialViolation, {
      code: "minimumBalanceRule",
      maxPartialWithdrawal: 4000,
    });

    const fullAvailableAllowed = validateSavingsTransactionFields({
      selected: baseAccount,
      balance: baseBalance,
      transTypeCd: "2",
      amount: "4500",
      mode: "CA",
      utrNo: "",
      transDate: "2025-02-01",
      effectDate: "2025-02-01",
      today: "2025-02-01",
    });
    assert.equal(fullAvailableAllowed, null);

    const badUtr = validateSavingsTransactionFields({
      selected: baseAccount,
      balance: baseBalance,
      transTypeCd: "1",
      amount: "500",
      mode: "OL",
      utrNo: "!bad",
      transDate: "2025-02-01",
      effectDate: "2025-02-01",
      today: "2025-02-01",
    });
    assert.deepEqual(badUtr, { code: "utrRequired" });
  });
});

describe("Customer KYC count merging and verification rules", () => {
  it("merges partial status counts without overwriting active buckets and enforces verification rules", () => {
    assert.equal(tabStatus("pending"), 0);
    assert.equal(tabStatus("verified"), 1);
    assert.equal(tabStatus("rejected"), 2);
    assert.equal(tabStatus("all"), undefined);

    const merged = mergeKycCounts({ pending: 14, verified: 3, rejected: 2 }, [
      [1, 88],
      [2, 5],
    ]);
    assert.deepEqual(merged, { pending: 14, verified: 88, rejected: 5 });

    assert.equal(parseDateValue("15/03/2026")?.getFullYear(), 2026);
    assert.equal(daysUntil("2026-03-20", new Date(2026, 2, 10)), 10);

    const kycRow = {
      memberKycId: 1,
      memberId: 10,
      memberCode: 10,
      memberName: "Alice",
      refCode: "M010",
      mobileNo: null,
      branchId: 1,
      branchCode: "BR1",
      branchName: "Main",
      memberStatusCd: 1,
      memberStatusDesc: "Active",
      docTypeCd: 1,
      docTypeDesc: "Aadhaar",
      kycNo: "1234",
      kycNoMasked: "XXXX1234",
      issueDate: null,
      expiryDate: null,
      isExpired: false,
      photoPath: null,
      backPhotoPath: null,
      verifyStatus: 0 as const,
      verifyStatusDesc: "Pending",
      verifiedBy: null,
      verifiedByName: null,
      verifiedAt: null,
      verifyRemarks: null,
      isActive: true,
      createdBy: 77,
      createdByName: "Maker",
      createdAt: null,
      updatedBy: null,
      updatedAt: null,
    };
    assert.equal(canVerifyKycDocument(kycRow, "77"), false);
    assert.equal(canVerifyKycDocument(kycRow, "88"), true);
    assert.equal(canVerifyKycDocument({ ...kycRow, memberStatusCd: 4 }, "88"), false);
  });
});
