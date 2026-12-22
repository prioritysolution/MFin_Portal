import { z } from "zod";
import {
  ACCOUNT_NO_PATTERN,
  IFSC_PATTERN,
  PAY_MODE_ADJUSTMENT,
  PAY_MODE_BANK_TRANSFER,
  PAY_MODE_CASH,
  PAY_MODE_CHEQUE,
  PAY_MODE_SB_ACCOUNT,
} from "../../los-disbursement.constants";

export type LoanApplicationMode = "individual" | "group";

export type LoanApplicationSectionKey =
  | "basic"
  | "charges"
  | "guarantor"
  | "mortgage"
  | "projects"
  | "liens";

export type HouseholdDraft = {
  totalFamilyMembers: string;
  earningMembers: string;
  dependentMembers: string;
  applicantIncome: string;
  spouseIncome: string;
  otherFamilyIncome: string;
  agriculturalIncome: string;
  businessIncome: string;
  otherIncome: string;
  foodExpense: string;
  rentExpense: string;
  educationExpense: string;
  medicalExpense: string;
  utilityExpense: string;
  transportExpense: string;
  otherExpense: string;
  externalMonthlyObligation: string;
  /** Optional direct monthly income total when detailed fields are blank (e.g. legacy prefill). */
  fallbackMonthlyIncome: string;
  /** Optional direct monthly expense total when detailed fields are blank. */
  fallbackMonthlyExpense: string;
};

export const emptyHouseholdDraft = (): HouseholdDraft => ({
  totalFamilyMembers: "",
  earningMembers: "",
  dependentMembers: "",
  applicantIncome: "",
  spouseIncome: "",
  otherFamilyIncome: "",
  agriculturalIncome: "",
  businessIncome: "",
  otherIncome: "",
  foodExpense: "",
  rentExpense: "",
  educationExpense: "",
  medicalExpense: "",
  utilityExpense: "",
  transportExpense: "",
  otherExpense: "",
  externalMonthlyObligation: "",
  fallbackMonthlyIncome: "",
  fallbackMonthlyExpense: "",
});

export type DisbursementDraft = {
  paymentModeCd: string;
  receiverName: string;
  payeeName: string;
  beneficiaryName: string;
  bankName: string;
  bankBranch: string;
  bankAccountNo: string;
  confirmAccountNo: string;
  ifscCode: string;
  sbAccountId: string;
  adjustmentRef: string;
  /** True when currently displayed bank details came unmodified from member master. */
  autofilledFromMember: boolean;
};

export const emptyDisbursementDraft = (): DisbursementDraft => ({
  paymentModeCd: String(PAY_MODE_CASH),
  receiverName: "",
  payeeName: "",
  beneficiaryName: "",
  bankName: "",
  bankBranch: "",
  bankAccountNo: "",
  confirmAccountNo: "",
  ifscCode: "",
  sbAccountId: "",
  adjustmentRef: "",
  autofilledFromMember: false,
});

export type GroupMemberDraft = {
  ecsMode?: boolean;
  tentativeVisitDate?: string;
  applicationFeeChoice?: import("../../utils/loan-fees").LoanFeeChoice | null;
  inheritScheme?: boolean;
  inheritTenure?: boolean;
  memberScheme?: import("@/features/master/loan-schemes/types/loan-schemes.types").LoanSchemeSetup;
  memberSlabs?: import("@/features/master/loan-roi-slabs/types/loan-roi-slabs.types").LoanSchemeSlab[];
  jointHolders?: (import("@/features/onboarding/member-registration/types/member.types").Member | null)[];
  guarantors?: import("../components/LoanGuarantorSection").PendingGuarantorDraft[];
  mortgages?: import("../components/LoanMortgageSection").PendingMortgageDraft[];
  project?: import("../components/LoanProjectsSection").ProjectFormDraft;
  depositLiens?: import("../components/LoanQueuedDepositLiens").DraftDepositLien[];
  householdEnabled?: boolean;
  householdFields?: import("../utils/loan-household").HouseholdFields;
  quoteKey?: string;
  quotation?: import("../utils/loan-calculations").LoanQuotationResult | null;
  purposeId?: number;
  tenure?: number;
  disbursement?: DisbursementDraft;
  previousAccountId?: number | null;
  previousOutstanding?: number | null;
  remarks?: string;
  customerId: number;
  memberCode: string;
  memberName: string;
  mobileNo: string | null;
  branchId: number | null;
  branchName: string | null;
  centerId: number | null;
  centerName: string | null;
  kycVerifiedCount: number;
  kycCount: number;
  loanPurpose: string;
  requestedAmount: string;
  household: HouseholdDraft;
  /** Optional local override note (flagged BACKEND_REQUIRED when header-level). */
  preferredPaymentModeCd?: string;
  notes?: string;
};

export const decimalStringSchema = z
  .string()
  .trim()
  .refine(
    (v) => v === "" || (/^\d+(\.\d{1,2})?$/.test(v) && Number.isFinite(Number(v))),
    "Enter a valid non-negative amount with up to 2 decimal places",
  );

export const positiveIntStringSchema = z
  .string()
  .trim()
  .refine((v) => /^\d+$/.test(v) && Number(v) > 0, "Enter a whole number greater than zero");

export function validateJointHolderSet(
  primaryId: number | null,
  joint1Id: number | null,
  joint2Id: number | null,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (joint1Id && primaryId && joint1Id === primaryId) {
    errors.joint1 = "jointSameAsPrimary";
  }
  if (joint2Id && primaryId && joint2Id === primaryId) {
    errors.joint2 = "jointSameAsPrimary";
  }
  if (joint1Id && joint2Id && joint1Id === joint2Id) {
    errors.joint2 = "jointDuplicate";
  }
  return errors;
}

export function canMemberActAsGuarantor(
  candidateMemberId: number,
  primaryId: number | null,
  joint1Id: number | null,
  joint2Id: number | null,
): boolean {
  if (!candidateMemberId) return false;
  if (primaryId && candidateMemberId === primaryId) return false;
  if (joint1Id && candidateMemberId === joint1Id) return false;
  if (joint2Id && candidateMemberId === joint2Id) return false;
  return true;
}

const MASKED_ACCOUNT_PATTERN = /^\*{4,}[0-9]{2,6}$/;

export function validateDisbursementDraft(
  draft: DisbursementDraft,
  options: {
    isGroupHeader?: boolean;
    requireSbAccountSelection?: boolean;
    allowMaskedAccount?: boolean;
    destinationOnly?: boolean;
  } = {},
): Record<string, string> {
  const errors: Record<string, string> = {};
  const mode = Number(draft.paymentModeCd);
  if (options.destinationOnly && mode === 0) return errors;
  if (!Number.isFinite(mode) || mode <= 0) {
    errors.paymentModeCd = "modeRequired";
    return errors;
  }

  if (mode === PAY_MODE_CASH) {
    return errors;
  }

  if (mode === PAY_MODE_CHEQUE || mode === PAY_MODE_ADJUSTMENT) {
    errors.paymentModeCd = "modeRequired";
    return errors;
  }

  if (mode === PAY_MODE_BANK_TRANSFER) {
    if (!options.destinationOnly && !draft.beneficiaryName.trim()) {
      errors.beneficiaryName = "beneficiaryRequired";
    }
    const acct = draft.bankAccountNo.trim();
    const isPreservedMasked =
      options.allowMaskedAccount === true && MASKED_ACCOUNT_PATTERN.test(acct);
    if (options.destinationOnly && ((!acct && !draft.ifscCode.trim()) || isPreservedMasked)) return errors;
    if (!isPreservedMasked && !ACCOUNT_NO_PATTERN.test(acct)) {
      errors.bankAccountNo = "accountInvalid";
    }
    if (draft.confirmAccountNo.trim() !== acct) {
      errors.confirmAccountNo = "accountMismatch";
    }
    const ifsc = draft.ifscCode.trim().toUpperCase();
    if (!IFSC_PATTERN.test(ifsc)) {
      errors.ifscCode = "ifscInvalid";
    }
    return errors;
  }

  if (mode === PAY_MODE_SB_ACCOUNT) {
    if (options.requireSbAccountSelection && !draft.sbAccountId) {
      errors.sbAccountId = "sbRequired";
    }
    return errors;
  }

  errors.paymentModeCd = "modeRequired";
  return errors;
}

export function validateHouseholdComposition(household: HouseholdDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const total = household.totalFamilyMembers.trim() ? Number(household.totalFamilyMembers) : null;
  const earning = household.earningMembers.trim() ? Number(household.earningMembers) : null;
  const dependent = household.dependentMembers.trim() ? Number(household.dependentMembers) : null;

  if (total != null && (!Number.isInteger(total) || total < 1)) {
    errors.totalFamilyMembers = "familyMin";
  }
  if (earning != null && (!Number.isInteger(earning) || earning < 0)) {
    errors.earningMembers = "nonNegative";
  }
  if (dependent != null && (!Number.isInteger(dependent) || dependent < 0)) {
    errors.dependentMembers = "nonNegative";
  }
  if (
    total != null &&
    earning != null &&
    dependent != null &&
    earning + dependent > total
  ) {
    errors.dependentMembers = "familyCountMismatch";
  }
  return errors;
}
