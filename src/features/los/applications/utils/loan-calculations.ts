import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import type { HouseholdDraft } from "../schemas/loan-application.schema";

/* ─── Exact Integer Paise Arithmetic ────────────────────────────────────── */

const MAX_PAISE_SAFE_DIGITS = 14;

const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);
const B3 = BigInt(3);
const B6 = BigInt(6);
const B12 = BigInt(12);
const B26 = BigInt(26);
const B30 = BigInt(30);
const B52 = BigInt(52);
const B100 = BigInt(100);
const B10000 = BigInt(10000);
const B100000 = BigInt(100000);
const RATE_SCALE = BigInt(1_000_000_000);

/** Parse decimal rupee input or number into integer paise (BigInt). */
export function parseRupeesToPaise(value: number | string | null | undefined): bigint {
  if (value == null || value === "") return B0;
  const raw = typeof value === "number" ? value.toFixed(2) : String(value).trim();
  if (!raw) return B0;
  const negative = raw.startsWith("-");
  const clean = negative ? raw.slice(1) : raw;
  if (!/^\d+(\.\d+)?$/.test(clean)) return B0;
  const [intPartRaw = "0", decPartRaw = ""] = clean.split(".");
  if (intPartRaw.length > MAX_PAISE_SAFE_DIGITS) return B0;
  const paddedDec = `${decPartRaw}000`;
  const twoDec = BigInt(paddedDec.slice(0, 2));
  const thirdDigit = Number(paddedDec[2] ?? "0");
  let total = BigInt(intPartRaw) * B100 + twoDec;
  if (thirdDigit >= 5) total += B1;
  return negative ? -total : total;
}

export function paiseToRupees(paise: bigint): number {
  return Number(paise) / 100;
}

/** Round half-up integer division for non-negative numerators. */
export function roundDivHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= B0) return B0;
  if (numerator < B0) {
    return -roundDivHalfUp(-numerator, denominator);
  }
  return (numerator + denominator / B2) / denominator;
}

/** Round integer paise to nearest whole rupee (expressed in paise: multiple of B100). */
export function roundPaiseToWholeRupee(paise: bigint): bigint {
  return roundDivHalfUp(paise, B100) * B100;
}

/* ─── Repayment Frequency Metadata ──────────────────────────────────────── */

export type RepaymentFrequencyMeta = {
  code: number | null;
  unitKey: "days" | "weeks" | "fortnights" | "months" | "quarters" | "halfYears" | "years" | "installments";
  label: string;
  periodsPerYear: number;
  stepDays: number | null;
  stepMonths: number | null;
  monthlyFactorNum: bigint;
  monthlyFactorDen: bigint;
};

export function getRepaymentFrequencyMeta(
  repayScheduleCd: number | null | undefined,
  repayScheduleDesc?: string | null,
): RepaymentFrequencyMeta {
  const desc = (repayScheduleDesc ?? "").trim();
  const lower = desc.toLowerCase();

  if (lower.includes("daily") || lower.includes("day")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "days",
      label: desc || "Daily",
      periodsPerYear: 365,
      stepDays: 1,
      stepMonths: null,
      monthlyFactorNum: B30,
      monthlyFactorDen: B1,
    };
  }
  if (lower.includes("fortnight") || lower.includes("biweek") || lower.includes("bi-week")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "fortnights",
      label: desc || "Fortnightly",
      periodsPerYear: 26,
      stepDays: 14,
      stepMonths: null,
      monthlyFactorNum: B26,
      monthlyFactorDen: B12,
    };
  }
  if (lower.includes("week")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "weeks",
      label: desc || "Weekly",
      periodsPerYear: 52,
      stepDays: 7,
      stepMonths: null,
      monthlyFactorNum: B52,
      monthlyFactorDen: B12,
    };
  }
  if (lower.includes("quarter")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "quarters",
      label: desc || "Quarterly",
      periodsPerYear: 4,
      stepDays: null,
      stepMonths: 3,
      monthlyFactorNum: B1,
      monthlyFactorDen: B3,
    };
  }
  if (lower.includes("half")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "halfYears",
      label: desc || "Half-Yearly",
      periodsPerYear: 2,
      stepDays: null,
      stepMonths: 6,
      monthlyFactorNum: B1,
      monthlyFactorDen: B6,
    };
  }
  if (lower.includes("year") || lower.includes("annual")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "years",
      label: desc || "Yearly",
      periodsPerYear: 1,
      stepDays: null,
      stepMonths: 12,
      monthlyFactorNum: B1,
      monthlyFactorDen: B12,
    };
  }
  if (lower.includes("month")) {
    return {
      code: repayScheduleCd ?? null,
      unitKey: "months",
      label: desc || "Monthly",
      periodsPerYear: 12,
      stepDays: null,
      stepMonths: 1,
      monthlyFactorNum: B1,
      monthlyFactorDen: B1,
    };
  }

  // Fallback when API omits description: standard option codes in MFIN grp 22
  switch (repayScheduleCd) {
    case 1:
      return {
        code: 1,
        unitKey: "days",
        label: "Daily",
        periodsPerYear: 365,
        stepDays: 1,
        stepMonths: null,
        monthlyFactorNum: B30,
        monthlyFactorDen: B1,
      };
    case 2:
      return {
        code: 2,
        unitKey: "weeks",
        label: "Weekly",
        periodsPerYear: 52,
        stepDays: 7,
        stepMonths: null,
        monthlyFactorNum: B52,
        monthlyFactorDen: B12,
      };
    case 3:
      return {
        code: 3,
        unitKey: "fortnights",
        label: "Fortnightly",
        periodsPerYear: 26,
        stepDays: 14,
        stepMonths: null,
        monthlyFactorNum: B26,
        monthlyFactorDen: B12,
      };
    case 4:
      return {
        code: 4,
        unitKey: "months",
        label: "Monthly",
        periodsPerYear: 12,
        stepDays: null,
        stepMonths: 1,
        monthlyFactorNum: B1,
        monthlyFactorDen: B1,
      };
    case 5:
      return {
        code: 5,
        unitKey: "quarters",
        label: "Quarterly",
        periodsPerYear: 4,
        stepDays: null,
        stepMonths: 3,
        monthlyFactorNum: B1,
        monthlyFactorDen: B3,
      };
    default:
      return {
        code: repayScheduleCd ?? null,
        unitKey: "months",
        label: desc || "Installments",
        periodsPerYear: 12,
        stepDays: null,
        stepMonths: 1,
        monthlyFactorNum: B1,
        monthlyFactorDen: B1,
      };
  }
}

export function addIsoDateStep(
  isoDate: string,
  meta: RepaymentFrequencyMeta,
  steps: number,
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;

  if (meta.stepDays != null) {
    const dt = new Date(Date.UTC(y, m - 1, d + meta.stepDays * steps));
    return dt.toISOString().slice(0, 10);
  }

  const totalMonths = meta.stepMonths ?? 1;
  const targetZeroMonth = m - 1 + totalMonths * steps;
  const targetYear = y + Math.floor(targetZeroMonth / 12);
  const targetMonthIndex = ((targetZeroMonth % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDayInMonth);
  return new Date(Date.UTC(targetYear, targetMonthIndex, clampedDay)).toISOString().slice(0, 10);
}

/* ─── Slab Resolution & Ambiguity Detection ─────────────────────────────── */

export type SlabResolutionStatus =
  | "idle"
  | "loading"
  | "resolved"
  | "missing"
  | "ambiguous"
  | "error";

export type SlabResolutionResult = {
  status: SlabResolutionStatus;
  slab: LoanSchemeSlab | null;
  matchingSlabs: LoanSchemeSlab[];
  reason?: string;
};

/**
 * Resolve applicable ROI slab for `(schemeId, amount, applicationDate)`.
 * Never guesses when multiple slabs match identically on the winning effective date.
 */
export function resolveApplicableSlab(
  slabs: LoanSchemeSlab[],
  schemeId: number | null,
  amount: number,
  applicationDate: string,
): SlabResolutionResult {
  if (!schemeId || !Number.isFinite(amount) || amount <= 0) {
    return { status: "idle", slab: null, matchingSlabs: [] };
  }

  const normalizedDate = /^\d{4}-\d{2}-\d{2}$/.test(applicationDate)
    ? applicationDate
    : "";

  const candidates = slabs.filter((slab) => {
    if (!slab.isActive) return false;
    if (slab.schemeId !== schemeId) return false;
    if (amount < slab.minAmount || amount > slab.maxAmount) return false;
    if (normalizedDate && slab.effectFrom && slab.effectFrom > normalizedDate) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    return {
      status: "missing",
      slab: null,
      matchingSlabs: [],
      reason: "noMatchingSlab",
    };
  }

  // Rank by latest effectFrom descending
  const sortedByDate = [...candidates].sort((a, b) => {
    const da = a.effectFrom ?? "";
    const db = b.effectFrom ?? "";
    if (da !== db) return db.localeCompare(da);
    const spanA = a.maxAmount - a.minAmount;
    const spanB = b.maxAmount - b.minAmount;
    if (spanA !== spanB) return spanA - spanB;
    return a.id - b.id;
  });

  const topEffectDate = sortedByDate[0]!.effectFrom ?? "";
  const sameDatePeers = sortedByDate.filter(
    (s) => (s.effectFrom ?? "") === topEffectDate,
  );

  // Overlapping ranges with the exact same effective date are ambiguous configuration errors.
  if (sameDatePeers.length > 1) {
    return {
      status: "ambiguous",
      slab: null,
      matchingSlabs: sameDatePeers,
      reason: "ambiguousSlab",
    };
  }

  return {
    status: "resolved",
    slab: sortedByDate[0]!,
    matchingSlabs: sameDatePeers,
  };
}

/* ─── Live Quotation Engine ─────────────────────────────────────────────── */

export type QuotationScheduleRow = {
  installmentNo: number;
  dueDate: string;
  openingPrincipal: number;
  principalDue: number;
  interestDue: number;
  installmentAmount: number;
  closingPrincipal: number;
};

export type LoanQuotationResult = {
  scheduleState?: "complete" | "partial" | "unavailable";
  serverDetails?: import("../../types/los.types").LoanApplicationQuote;
  source: "indicative" | "authoritative";
  principal: number;
  roiPercent: number;
  calculationMethod: "zero_interest" | "amt_per_1000" | "flat" | "reducing_balance" | "unavailable";
  calculationMethodLabel: string;
  tenure: number;
  installmentCount: number;
  frequency: RepaymentFrequencyMeta;
  installmentAmount: number;
  monthlyEquivalentInstallment: number | null;
  totalInterestPayable: number;
  totalRepaymentAmount: number;
  applicableChargesTotal: number;
  upfrontDeductionsTotal: number;
  estimatedNetDisbursement: number;
  proposedDisbursementDate: string;
  firstInstallmentDate: string;
  estimatedMaturityDate: string;
  aprPercent: number | null;
  schedulePreview: QuotationScheduleRow[];
};

export type LoanQuotationInput = {
  principal: number;
  roiPercent: number;
  tenure: number;
  scheme: LoanSchemeSetup | null;
  slab: LoanSchemeSlab | null;
  applicationDate: string;
  applicableChargesTotal?: number;
  upfrontDeductionsTotal?: number;
  repayScheduleCdOverride?: number | null;
  repayScheduleDescOverride?: string | null;
};

function isFlatInterestScheme(scheme: LoanSchemeSetup | null): boolean {
  if (!scheme) return false;
  const inttDesc = (scheme.inttTypeDesc ?? "").toLowerCase();
  if (inttDesc.includes("flat") || inttDesc.includes("simple")) return true;
  if (inttDesc.includes("reduc") || inttDesc.includes("diminish") || inttDesc.includes("emi")) {
    return false;
  }
  return scheme.inttTypeCd === 1 && scheme.repayTypeCd === 1;
}

export function computeMonthlyEquivalent(
  installmentAmount: number,
  frequency: RepaymentFrequencyMeta,
): number {
  const instPaise = parseRupeesToPaise(installmentAmount);
  const eqPaise = roundDivHalfUp(
    instPaise * frequency.monthlyFactorNum,
    frequency.monthlyFactorDen,
  );
  return paiseToRupees(eqPaise);
}

export function calculateLoanQuotation(
  input: LoanQuotationInput,
): LoanQuotationResult | null {
  const { principal, roiPercent, tenure, scheme, slab, applicationDate } = input;
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isInteger(tenure) || tenure <= 0) {
    return null;
  }

  const principalPaise = parseRupeesToPaise(principal);
  if (principalPaise <= B0) return null;

  const scheduleCd =
    input.repayScheduleCdOverride ??
    slab?.repayScheduleCd ??
    scheme?.repayScheduleCd ??
    null;
  const scheduleDesc =
    input.repayScheduleDescOverride ??
    slab?.repayScheduleDesc ??
    scheme?.repayScheduleDesc ??
    null;
  const frequency = getRepaymentFrequencyMeta(scheduleCd, scheduleDesc);

  const chargesPaise = parseRupeesToPaise(input.applicableChargesTotal ?? 0);
  const upfrontPaise = parseRupeesToPaise(input.upfrontDeductionsTotal ?? 0);
  const netDisbursementPaise =
    principalPaise > upfrontPaise ? principalPaise - upfrontPaise : B0;

  const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(applicationDate)
    ? applicationDate
    : new Date().toISOString().slice(0, 10);
  const firstDueDate = addIsoDateStep(baseDate, frequency, 1);
  const maturityDate = addIsoDateStep(baseDate, frequency, tenure);

  const n = BigInt(tenure);
  const schedulePreview: QuotationScheduleRow[] = [];

  let method: LoanQuotationResult["calculationMethod"] = "reducing_balance";
  let methodLabel = scheme?.inttTypeDesc?.trim() || "Reducing Balance";
  let installmentPaise = B0;
  let totalInterestPaise = B0;
  let totalRepaymentPaise = B0;

  // 1) Zero-interest loan
  if (!Number.isFinite(roiPercent) || roiPercent <= 0) {
    method = "zero_interest";
    methodLabel = "Zero Interest";
    installmentPaise = roundDivHalfUp(principalPaise, n);
    let remaining = principalPaise;
    for (let i = 1; i <= tenure; i += 1) {
      const pDue = i === tenure ? remaining : installmentPaise;
      const opening = remaining;
      remaining = opening - pDue;
      schedulePreview.push({
        installmentNo: i,
        dueDate: addIsoDateStep(baseDate, frequency, i),
        openingPrincipal: paiseToRupees(opening),
        principalDue: paiseToRupees(pDue),
        interestDue: 0,
        installmentAmount: paiseToRupees(pDue),
        closingPrincipal: paiseToRupees(remaining),
      });
    }
    totalRepaymentPaise = principalPaise;
    totalInterestPaise = B0;
  } else if (
    slab?.amtPer1000 != null &&
    Number.isFinite(slab.amtPer1000) &&
    slab.amtPer1000 > 0
  ) {
    // 2) Verified slab amtPer1000 rule
    method = "amt_per_1000";
    methodLabel = scheme?.inttTypeDesc?.trim() || "Per ₹1,000 Slab Chart";
    const amtPer1000Paise = parseRupeesToPaise(slab.amtPer1000);
    installmentPaise = roundDivHalfUp(principalPaise * amtPer1000Paise, B100000);
    totalRepaymentPaise = installmentPaise * n;
    totalInterestPaise =
      totalRepaymentPaise > principalPaise ? totalRepaymentPaise - principalPaise : B0;

    // Distribute interest & principal across installments cleanly so principal sums to principalPaise
    const avgInterest = roundDivHalfUp(totalInterestPaise, n);
    let remPrincipal = principalPaise;
    let remInterest = totalInterestPaise;
    for (let i = 1; i <= tenure; i += 1) {
      const opening = remPrincipal;
      const iDue = i === tenure ? remInterest : avgInterest;
      const pDue = i === tenure ? remPrincipal : installmentPaise - iDue;
      remInterest -= iDue;
      remPrincipal -= pDue;
      schedulePreview.push({
        installmentNo: i,
        dueDate: addIsoDateStep(baseDate, frequency, i),
        openingPrincipal: paiseToRupees(opening),
        principalDue: paiseToRupees(pDue),
        interestDue: paiseToRupees(iDue),
        installmentAmount: paiseToRupees(pDue + iDue),
        closingPrincipal: paiseToRupees(remPrincipal),
      });
    }
  } else if (isFlatInterestScheme(scheme)) {
    // 3) Flat-rate interest
    method = "flat";
    methodLabel = scheme?.inttTypeDesc?.trim() || "Flat Rate";
    const roiBps = BigInt(Math.round(roiPercent * 100)); // e.g. 12.50% -> 1250
    totalInterestPaise = roundDivHalfUp(
      principalPaise * roiBps * n,
      B10000 * BigInt(frequency.periodsPerYear),
    );
    totalRepaymentPaise = principalPaise + totalInterestPaise;
    installmentPaise = roundDivHalfUp(totalRepaymentPaise, n);

    const perInstPrincipal = roundDivHalfUp(principalPaise, n);
    const perInstInterest = roundDivHalfUp(totalInterestPaise, n);
    let remPrincipal = principalPaise;
    let remInterest = totalInterestPaise;
    for (let i = 1; i <= tenure; i += 1) {
      const opening = remPrincipal;
      const pDue = i === tenure ? remPrincipal : perInstPrincipal;
      const iDue = i === tenure ? remInterest : perInstInterest;
      remPrincipal -= pDue;
      remInterest -= iDue;
      schedulePreview.push({
        installmentNo: i,
        dueDate: addIsoDateStep(baseDate, frequency, i),
        openingPrincipal: paiseToRupees(opening),
        principalDue: paiseToRupees(pDue),
        interestDue: paiseToRupees(iDue),
        installmentAmount: paiseToRupees(pDue + iDue),
        closingPrincipal: paiseToRupees(remPrincipal),
      });
    }
  } else {
    // 4) Reducing balance EMI with exact paise schedule & final installment balance
    method = "reducing_balance";
    methodLabel = scheme?.inttTypeDesc?.trim() || "Reducing Balance";
    const periodRate = roiPercent / 100 / frequency.periodsPerYear;
    const factor = Math.pow(1 + periodRate, tenure);
    const principalNum = paiseToRupees(principalPaise);
    const exactEmi =
      factor > 1
        ? (principalNum * periodRate * factor) / (factor - 1)
        : principalNum / tenure;

    // Round periodic installment to whole rupee if scheme typically rounds EMIs, or 2 decimals in paise
    installmentPaise = parseRupeesToPaise(exactEmi);
    const scaledRate = BigInt(Math.round(periodRate * Number(RATE_SCALE)));

    let remPrincipal = principalPaise;
    let accumInterest = B0;
    let accumRepayment = B0;

    for (let i = 1; i <= tenure; i += 1) {
      const opening = remPrincipal;
      const iDue = roundDivHalfUp(opening * scaledRate, RATE_SCALE);
      let pDue: bigint;
      if (i === tenure) {
        pDue = remPrincipal;
      } else {
        const candidate = installmentPaise > iDue ? installmentPaise - iDue : B0;
        pDue = candidate > remPrincipal ? remPrincipal : candidate;
      }
      const totalDue = pDue + iDue;
      remPrincipal -= pDue;
      accumInterest += iDue;
      accumRepayment += totalDue;

      schedulePreview.push({
        installmentNo: i,
        dueDate: addIsoDateStep(baseDate, frequency, i),
        openingPrincipal: paiseToRupees(opening),
        principalDue: paiseToRupees(pDue),
        interestDue: paiseToRupees(iDue),
        installmentAmount: paiseToRupees(totalDue),
        closingPrincipal: paiseToRupees(remPrincipal),
      });
    }

    totalInterestPaise = accumInterest;
    totalRepaymentPaise = accumRepayment;
  }

  const installmentAmount = paiseToRupees(installmentPaise);
  return {
    source: "indicative",
    principal: paiseToRupees(principalPaise),
    roiPercent,
    calculationMethod: method,
    calculationMethodLabel: methodLabel,
    tenure,
    installmentCount: tenure,
    frequency,
    installmentAmount,
    monthlyEquivalentInstallment: computeMonthlyEquivalent(installmentAmount, frequency),
    totalInterestPayable: paiseToRupees(totalInterestPaise),
    totalRepaymentAmount: paiseToRupees(totalRepaymentPaise),
    applicableChargesTotal: paiseToRupees(chargesPaise),
    upfrontDeductionsTotal: paiseToRupees(upfrontPaise),
    estimatedNetDisbursement: paiseToRupees(netDisbursementPaise),
    proposedDisbursementDate: baseDate,
    firstInstallmentDate: firstDueDate,
    estimatedMaturityDate: maturityDate,
    aprPercent: null,
    schedulePreview,
  };
}

/* ─── Household Assessment Arithmetic ───────────────────────────────────── */

export type HouseholdComputedSummary = {
  hasAnyIncomeInput: boolean;
  hasAnyExpenseInput: boolean;
  monthlyIncome: number | null;
  annualIncome: number | null;
  monthlyExpenditure: number | null;
  netDisposableBeforeLoans: number | null;
  externalObligation: number;
  totalExistingObligation: number;
  proposedMonthlyInstallment: number | null;
  remainingDisposableIncome: number | null;
  foirPercent: number | null;
};

export function computeHouseholdSummary(
  draft: HouseholdDraft,
  proposedMonthlyInstallment: number | null,
  internalMonthlyObligation = 0,
): HouseholdComputedSummary {
  const incomeParts = [
    draft.applicantIncome,
    draft.spouseIncome,
    draft.otherFamilyIncome,
    draft.agriculturalIncome,
    draft.businessIncome,
    draft.otherIncome,
  ];
  const hasDetailedIncome = incomeParts.some((v) => v.trim() !== "");
  const hasAnyIncomeInput =
    hasDetailedIncome || draft.fallbackMonthlyIncome.trim() !== "";

  const detailedIncomePaise = incomeParts.reduce(
    (sum, part) => sum + parseRupeesToPaise(part),
    B0,
  );
  const monthlyIncomePaise = hasDetailedIncome
    ? detailedIncomePaise
    : parseRupeesToPaise(draft.fallbackMonthlyIncome);

  const expenseParts = [
    draft.foodExpense,
    draft.rentExpense,
    draft.educationExpense,
    draft.medicalExpense,
    draft.utilityExpense,
    draft.transportExpense,
    draft.otherExpense,
  ];
  const hasDetailedExpense = expenseParts.some((v) => v.trim() !== "");
  const hasAnyExpenseInput =
    hasDetailedExpense || draft.fallbackMonthlyExpense.trim() !== "";

  const detailedExpensePaise = expenseParts.reduce(
    (sum, part) => sum + parseRupeesToPaise(part),
    B0,
  );
  const monthlyExpensePaise = hasDetailedExpense
    ? detailedExpensePaise
    : parseRupeesToPaise(draft.fallbackMonthlyExpense);

  const externalOblPaise = parseRupeesToPaise(draft.externalMonthlyObligation);
  const internalOblPaise = parseRupeesToPaise(internalMonthlyObligation);
  const totalExistingOblPaise = externalOblPaise + internalOblPaise;
  const proposedPaise = parseRupeesToPaise(proposedMonthlyInstallment);

  const netDisposablePaise = hasAnyIncomeInput
    ? monthlyIncomePaise - (hasAnyExpenseInput ? monthlyExpensePaise : B0)
    : null;
  const remainingPaise =
    netDisposablePaise != null && proposedMonthlyInstallment != null
      ? netDisposablePaise - totalExistingOblPaise - proposedPaise
      : null;

  const monthlyIncomeNum = hasAnyIncomeInput ? paiseToRupees(monthlyIncomePaise) : null;
  const totalDebtBurden = totalExistingOblPaise + proposedPaise;
  const foirPercent =
    proposedMonthlyInstallment != null && hasAnyIncomeInput && monthlyIncomePaise > B0
      ? Number(
          roundDivHalfUp(totalDebtBurden * B10000, monthlyIncomePaise),
        ) / 100
      : null;

  return {
    hasAnyIncomeInput,
    hasAnyExpenseInput,
    monthlyIncome: monthlyIncomeNum,
    annualIncome:
      hasAnyIncomeInput ? paiseToRupees(monthlyIncomePaise * B12) : null,
    monthlyExpenditure: hasAnyExpenseInput
      ? paiseToRupees(monthlyExpensePaise)
      : null,
    netDisposableBeforeLoans:
      netDisposablePaise != null ? paiseToRupees(netDisposablePaise) : null,
    externalObligation: paiseToRupees(externalOblPaise),
    totalExistingObligation: paiseToRupees(totalExistingOblPaise),
    proposedMonthlyInstallment: proposedMonthlyInstallment == null ? null : paiseToRupees(proposedPaise),
    remainingDisposableIncome:
      remainingPaise != null ? paiseToRupees(remainingPaise) : null,
    foirPercent,
  };
}

/* ─── Loan Cycle & Previous History ─────────────────────────────────────── */

export type MemberLoanHistorySummary = {
  loanCycle: number;
  isFirstLoan: boolean;
  historicalQualifyingLoansCount: number;
  activeLoanCount: number;
  totalOutstanding: number;
  totalOverdue: number;
  maxDpdDays: number;
  pendingApplications: Member360["applications"];
  loans: Member360["loans"];
};

export function computeMemberLoanHistorySummary(
  member360: Member360 | null,
  options: { editingApplicationId?: number | null; backendLoanCycle?: number | null } = {},
): MemberLoanHistorySummary {
  const loans = member360?.loans ?? [];
  const apps = member360?.applications ?? [];

  // Count actual historical disbursed/closed/written-off loans (do not double-count active application)
  const qualifyingLoans = Array.from(new Map(loans.filter((loan) => loan.loanAccountId > 0).map((loan) => [loan.loanAccountId, loan])).values());
  const activeLoans = qualifyingLoans.filter((loan) => !loan.isClosed);

  const totalOutPaise = activeLoans.reduce(
    (sum, loan) => sum + parseRupeesToPaise(loan.outstanding),
    B0,
  );
  const totalOverduePaise = activeLoans.reduce(
    (sum, loan) => sum + parseRupeesToPaise(loan.overdueAmount),
    B0,
  );
  const maxDpdDays = activeLoans.reduce(
    (max, loan) => Math.max(max, loan.overdueDays ?? 0),
    0,
  );

  // Pending / resubmission apps excluding the application currently being edited
  const pendingApplications = apps.filter((a) => {
    if (a.applicationId === (options.editingApplicationId ?? null)) return false;
    const desc = (a.statusDesc ?? "").toLowerCase();
    return (
      desc.includes("submit") ||
      desc.includes("resubmi") ||
      desc.includes("pending")
    );
  });

  const computedCycle = qualifyingLoans.length + 1;
  const loanCycle =
    options.backendLoanCycle && options.backendLoanCycle > 0
      ? options.backendLoanCycle
      : computedCycle;

  return {
    loanCycle,
    isFirstLoan: qualifyingLoans.length === 0,
    historicalQualifyingLoansCount: qualifyingLoans.length,
    activeLoanCount: activeLoans.length,
    totalOutstanding: paiseToRupees(totalOutPaise),
    totalOverdue: paiseToRupees(totalOverduePaise),
    maxDpdDays,
    pendingApplications,
    loans: qualifyingLoans,
  };
}

/* ─── Account Masking ───────────────────────────────────────────────────── */

export function maskAccountNumber(accountNo: string | null | undefined): string {
  const raw = (accountNo ?? "").trim();
  if (!raw) return "—";
  if (raw.length <= 4) return raw;
  return `${"•".repeat(Math.max(4, raw.length - 4))}${raw.slice(-4)}`;
}
