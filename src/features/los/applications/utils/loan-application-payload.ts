import type {
  LoanApplicationAddInput,
  LoanApplicationBulkAddInput,
  LoanApplicationBulkAddMember,
  LoanApplicationEditInput,
} from "../../types/los.types";
import {
  PAY_MODE_ADJUSTMENT,
  PAY_MODE_BANK_TRANSFER,
  PAY_MODE_CASH,
  PAY_MODE_CHEQUE,
  PAY_MODE_SB_ACCOUNT,
} from "../../los-disbursement.constants";
import type {
  DisbursementDraft,
  GroupMemberDraft,
} from "../schemas/loan-application.schema";
import {
  computeHouseholdSummary,
  paiseToRupees,
  parseRupeesToPaise,
  type LoanQuotationResult,
  type RepaymentFrequencyMeta,
} from "./loan-calculations";

export function buildPaymentFieldsPayload(draft: DisbursementDraft): Pick<
  LoanApplicationAddInput,
  | "payment_mode_cd"
  | "beneficiary_name"
  | "bank_name"
  | "bank_account_no"
  | "ifsc_code"
  | "sb_account_id"
  | "adjustment_ref"
> {
  const mode = Number(draft.paymentModeCd) || PAY_MODE_CASH;
  if (mode === PAY_MODE_CASH) {
    return {
      payment_mode_cd: PAY_MODE_CASH,
      beneficiary_name: draft.receiverName.trim() || undefined,
    };
  }
  if (mode === PAY_MODE_CHEQUE) {
    return {
      payment_mode_cd: PAY_MODE_CHEQUE,
      beneficiary_name: draft.payeeName.trim() || undefined,
    };
  }
  if (mode === PAY_MODE_BANK_TRANSFER) {
    return {
      payment_mode_cd: PAY_MODE_BANK_TRANSFER,
      beneficiary_name: draft.beneficiaryName.trim() || undefined,
      bank_name: draft.bankName.trim() || undefined,
      bank_account_no: draft.bankAccountNo.trim() || undefined,
      ifsc_code: draft.ifscCode.trim().toUpperCase() || undefined,
    };
  }
  if (mode === PAY_MODE_SB_ACCOUNT) {
    return {
      payment_mode_cd: PAY_MODE_SB_ACCOUNT,
      sb_account_id: draft.sbAccountId ? Number(draft.sbAccountId) : undefined,
    };
  }
  if (mode === PAY_MODE_ADJUSTMENT) {
    return {
      payment_mode_cd: PAY_MODE_ADJUSTMENT,
      adjustment_ref: draft.adjustmentRef.trim() || undefined,
    };
  }
  return { payment_mode_cd: mode };
}

export function buildIndividualAddPayload(params: {
  applicationDate: string;
  custTypeCd: number;
  custIdPrimary: number;
  custIdJoint1: number | null;
  custIdJoint2: number | null;
  schemeId: number;
  purposeId: number | null;
  applAmount: number;
  applTenure: number;
  repayDurationCd: number;
  foId: number | null;
  branchId: number | null;
  remarks: string;
  disbursement: DisbursementDraft;
}): LoanApplicationAddInput {
  return {
    application_date: params.applicationDate || undefined,
    cust_type_cd: params.custTypeCd,
    cust_id_primary: params.custIdPrimary,
    cust_id_joint1: params.custIdJoint1 ?? undefined,
    cust_id_joint2: params.custIdJoint2 ?? undefined,
    scheme_id: params.schemeId,
    purpose_id: params.purposeId ?? undefined,
    appl_amount: params.applAmount,
    appl_tenure: params.applTenure,
    repay_duration_cd: params.repayDurationCd,
    fo_id: params.foId ?? undefined,
    branch_id: params.branchId ?? undefined,
    remarks: params.remarks.trim() || undefined,
    ...buildPaymentFieldsPayload(params.disbursement),
  };
}

export function buildIndividualEditPayload(params: {
  applicationId: number;
  applAmount: number;
  applTenure: number;
  repayDurationCd: number;
  purposeId: number | null;
  foId: number | null;
  custIdJoint1: number | null;
  custIdJoint2: number | null;
  remarks: string;
  disbursement: DisbursementDraft;
}): LoanApplicationEditInput {
  return {
    application_id: params.applicationId,
    appl_amount: params.applAmount,
    appl_tenure: params.applTenure,
    repay_duration_cd: params.repayDurationCd,
    purpose_id: params.purposeId ?? undefined,
    cust_id_joint1: params.custIdJoint1 ?? null,
    cust_id_joint2: params.custIdJoint2 ?? null,
    fo_id: params.foId ?? undefined,
    remarks: params.remarks.trim() || undefined,
    ...buildPaymentFieldsPayload(params.disbursement),
  };
}

export function toBulkMemberPayload(
  member: GroupMemberDraft,
): LoanApplicationBulkAddMember {
  const hhSummary = computeHouseholdSummary(member.household, 0);
  return {
    customer_id: member.customerId,
    requested_amount: Number(member.requestedAmount),
    loan_purpose: member.loanPurpose.trim() || undefined,
    monthly_income: hhSummary.monthlyIncome ?? undefined,
    monthly_expense: hhSummary.monthlyExpenditure ?? undefined,
    existing_loan_obligation:
      member.household.externalMonthlyObligation.trim() !== ""
        ? hhSummary.externalObligation
        : undefined,
  };
}

export function buildGroupBulkAddPayload(params: {
  applicationDate: string;
  groupId: number;
  centerId: number | null;
  schemeId: number;
  purposeId: number | null;
  applTenure: number;
  repayDurationCd: number;
  foId: number | null;
  branchId: number | null;
  remarks: string;
  disbursement: DisbursementDraft;
  members: GroupMemberDraft[];
}): LoanApplicationBulkAddInput {
  return {
    application_date: params.applicationDate || undefined,
    group_id: params.groupId,
    center_id: params.centerId ?? undefined,
    scheme_id: params.schemeId,
    purpose_id: params.purposeId ?? undefined,
    appl_tenure: params.applTenure,
    repay_duration_cd: params.repayDurationCd,
    fo_id: params.foId ?? undefined,
    branch_id: params.branchId ?? undefined,
    remarks: params.remarks.trim() || undefined,
    ...buildPaymentFieldsPayload(params.disbursement),
    members: params.members.map(toBulkMemberPayload),
  };
}

export function buildGroupEditPayload(params: {
  applicationId: number;
  groupId: number | null;
  applTenure: number;
  repayDurationCd: number;
  foId: number | null;
  remarks: string;
  disbursement: DisbursementDraft;
  members: GroupMemberDraft[];
}): LoanApplicationEditInput {
  const memberTotalPaise = params.members.reduce(
    (sum, m) => sum + parseRupeesToPaise(m.requestedAmount),
    BigInt(0),
  );
  return {
    application_id: params.applicationId,
    group_id: params.groupId ?? undefined,
    appl_amount: paiseToRupees(memberTotalPaise),
    appl_tenure: params.applTenure,
    repay_duration_cd: params.repayDurationCd,
    fo_id: params.foId ?? undefined,
    remarks: params.remarks.trim() || undefined,
    ...buildPaymentFieldsPayload(params.disbursement),
    members: params.members.map(toBulkMemberPayload),
  };
}

export type InstallmentFrequencyBucket = {
  frequencyKey: string;
  label: string;
  installmentTotal: number;
  memberCount: number;
};

export type GroupAggregateTotals = {
  participatingMembers: number;
  validQuotedMembers: number;
  totalRequestedAmount: number;
  totalEstimatedInterest: number;
  totalRepaymentAmount: number;
  installmentsByFrequency: InstallmentFrequencyBucket[];
};

export function computeGroupAggregateTotals(
  entries: {
    requestedAmount: number;
    quotation: LoanQuotationResult | null;
    frequency?: RepaymentFrequencyMeta | null;
  }[],
): GroupAggregateTotals {
  let reqPaise = BigInt(0);
  let intPaise = BigInt(0);
  let repPaise = BigInt(0);
  let validQuotedMembers = 0;

  const freqMap = new Map<
    string,
    { label: string; paise: bigint; count: number }
  >();

  for (const entry of entries) {
    reqPaise += parseRupeesToPaise(entry.requestedAmount);
    if (entry.quotation) {
      validQuotedMembers += 1;
      intPaise += parseRupeesToPaise(entry.quotation.totalInterestPayable);
      repPaise += parseRupeesToPaise(entry.quotation.totalRepaymentAmount);

      const freq = entry.quotation.frequency;
      const key = `${freq.unitKey}:${freq.label}`;
      const prev = freqMap.get(key);
      const instPaise = parseRupeesToPaise(entry.quotation.installmentAmount);
      if (prev) {
        prev.paise += instPaise;
        prev.count += 1;
      } else {
        freqMap.set(key, {
          label: freq.label,
          paise: instPaise,
          count: 1,
        });
      }
    }
  }

  return {
    participatingMembers: entries.length,
    validQuotedMembers,
    totalRequestedAmount: paiseToRupees(reqPaise),
    totalEstimatedInterest: paiseToRupees(intPaise),
    totalRepaymentAmount: paiseToRupees(repPaise),
    installmentsByFrequency: Array.from(freqMap.entries()).map(([key, bucket]) => ({
      frequencyKey: key,
      label: bucket.label,
      installmentTotal: paiseToRupees(bucket.paise),
      memberCount: bucket.count,
    })),
  };
}
