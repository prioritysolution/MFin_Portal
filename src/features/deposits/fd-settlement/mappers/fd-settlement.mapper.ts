import type {
  SettlementAccountDto,
  SettlementQuoteDto,
  SettlementRequestDto,
  SettlementSaveValues,
} from "../schemas/fd-settlement.schema";
import type {
  AccountStatus,
  AccountStatusFilter,
  HoldingMode,
  KycState,
  PaymentMode,
  ReasonCode,
  RequestStatus,
  RestrictionCode,
  SchemeCode,
  SettlementAccount,
  SettlementQuote,
  SettlementRequest,
  SettlementType,
} from "../types/fd-settlement.types";
import { apiDateToIso, isoDateToApi } from "@/lib/date-format";

/** Code tables shared with Laravel. See docs/fd-settlement-api.md. */
export const SETTLEMENT_TYPE_CD: Record<SettlementType, number> = { maturity: 1, premature: 2, renewal: 3 };
export const REASON_CD: Record<ReasonCode, number> = { customer: 1, financial: 2, other: 3 };
export const PAY_MODE_CD: Record<PaymentMode, number> = { cash: 1, cheque: 2, neft: 3, savings: 4 };
export const REQUEST_STATUS_CD: Record<RequestStatus, number> = {
  draft: 1,
  pending: 2,
  approved: 3,
  rejected: 4,
  settled: 5,
};
/** Option group 9. Any-2-of-3 and authorised signatory are shown as joint. */
const OP_MODE: Record<number, HoldingMode> = { 1: "single", 2: "joint", 3: "eitherOrSurvivor", 4: "joint", 5: "joint" };

function invert<T extends string>(table: Record<T, number>): Map<number, T> {
  return new Map(Object.entries(table).map(([key, code]) => [code as number, key as T]));
}

const SETTLEMENT_TYPES = invert(SETTLEMENT_TYPE_CD);
const REASONS = invert(REASON_CD);
const PAY_MODES = invert(PAY_MODE_CD);
const REQUEST_STATUSES = invert(REQUEST_STATUS_CD);

function pick<T extends string>(value: string | null | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function text(value: string | number | null | undefined): string {
  return value == null ? "" : String(value).trim();
}

function amount(value: number | null | undefined): number {
  return value ?? 0;
}

function codes<T extends string>(values: number[] | null | undefined, table: Map<number, T>): T[] {
  return (values ?? []).flatMap((code) => {
    const value = table.get(code);
    return value ? [value] : [];
  });
}

export function mapSettlementAccountDto(dto: SettlementAccountDto): SettlementAccount {
  const restriction = dto.restriction
    ? pick<RestrictionCode>(dto.restriction, ["lien", "settled", "kyc"], "settled")
    : null;
  return {
    id: dto.account_id,
    accountNumber: text(dto.account_no),
    customerName: text(dto.holder_name),
    customerId: text(dto.cust_ref_code) || text(dto.cust_id),
    kyc: pick<KycState>(dto.kyc_status, ["verified", "due", "restricted"], "due"),
    holding: OP_MODE[dto.op_mode_cd ?? 1] ?? "single",
    branchId: dto.branch_id ?? null,
    branchName: text(dto.branch_name),
    scheme: pick<SchemeCode>(dto.scheme_type, ["FD", "MIS", "OTHER"], "OTHER"),
    schemeName: text(dto.scheme_name),
    schemeCode: text(dto.scheme_code),
    productName: text(dto.prod_type_desc),
    maturityInstruction: dto.maturity_instruction_cd ?? null,
    isRenewable: dto.is_renewable === true,
    confirmedTerms: dto.confirmed_terms ?? null,
    openingSlab: dto.opening_slab ?? null,
    period: [dto.period_yy ?? null, dto.period_mm ?? null, dto.period_dd ?? null],
    installmentCount: dto.inst_no ?? null,
    payoutSavingsAccounts: dto.payout_savings_accounts?.filter((row) => row.account_id > 0).map((row) => ({
      accountId: row.account_id,
      accountNo: text(row.full_account_no) || text(row.account_no),
      name: text(row.holder_name) || text(row.name),
    })) ?? (dto.sb_account_id && dto.sb_account_id > 0 ? [{
      accountId: dto.sb_account_id,
      accountNo: text(dto.sb_account_no),
      name: text(dto.sb_holder_name) || text(dto.holder_name),
    }] : []),
    status: pick<AccountStatus>(dto.account_status, ["active", "matured", "closed", "settled"], "active"),
    principal: amount(dto.principal_amount),
    currentBalance: dto.current_balance ?? null,
    maturityAmount: dto.maturity_amount ?? null,
    elapsedDays: dto.elapsed_days ?? null,
    elapsedMonths: dto.elapsed_months ?? null,
    lockEndDate: apiDateToIso(dto.lock_end_date) ?? "",
    ratePercent: amount(dto.roi),
    openDate: apiDateToIso(dto.opening_date ?? dto.start_date) ?? "",
    maturityDate: apiDateToIso(dto.maturity_date) ?? "",
    tenureMonths: dto.period_months ?? 0,
    payoutFrequency: dto.payout_type === "periodic" ? "periodic" : "cumulative",
    eligible: dto.eligible ?? restriction == null,
    restriction,
    permittedTypes: codes(dto.permitted_types, SETTLEMENT_TYPES),
    paymentMethods: codes(dto.payment_methods, PAY_MODES),
    linkedAccount:
      dto.sb_account_id != null
        ? {
            accountId: dto.sb_account_id,
            accountNo: text(dto.sb_account_no),
            name: text(dto.sb_holder_name) || text(dto.holder_name),
          }
        : null,
    mis: dto.mis
      ? {
          monthlyInterest: amount(dto.mis.monthly_interest),
          lastPaidDate: text(dto.mis.last_paid_date),
          totalInterestPaid: amount(dto.mis.total_interest_paid),
          unpaidInstallments: dto.mis.unpaid_installments ?? 0,
          pendingInterest: amount(dto.mis.pending_interest),
          recoverableExcess: amount(dto.mis.recoverable_excess),
        }
      : null,
  };
}

export function mapSettlementQuoteDto(dto: SettlementQuoteDto): SettlementQuote | null {
  if (dto.net_payable == null) return null;
  return {
    quoteId: text(dto.quote_id),
    settlementDate: apiDateToIso(dto.settlement_date) ?? "",
    settlementType: SETTLEMENT_TYPES.get(dto.settlement_type_cd ?? 0) ?? null,
    appliedSlab: dto.applied_slab ?? null,
    renewal: dto.charge_context?.renewal_amount != null && dto.charge_context.payout_amount != null
      ? { principal: dto.charge_context.renewal_amount, payout: dto.charge_context.payout_amount, terms: dto.charge_context.renewal_terms, slab: dto.applied_slab }
      : null,
    warning: text(dto.warning),
    expiresOn: apiDateToIso(dto.valid_till) ?? "",
    principal: amount(dto.principal_amount),
    interest: amount(dto.interest_amount),
    overdueInterest: amount(dto.overdue_interest),
    interestRecovery: amount(dto.interest_recovery),
    penalty: amount(dto.penalty_amount),
    tds: amount(dto.tds_amount),
    otherDeductions: amount(dto.other_deductions),
    netPayable: dto.net_payable,
    chargeContext: dto.charge_context ? {
      slabId: dto.charge_context.slab_id ?? null,
      bandId: dto.charge_context.band_id ?? null,
      revision: dto.charge_context.revision ?? null,
      chargeId: dto.charge_context.charge_id ?? null,
      penaltyRate: dto.charge_context.penalty_rate ?? null,
      interestMethod: dto.charge_context.interest_method ?? null,
      interestMethodDesc: dto.charge_context.interest_method_desc ?? null,
      baseRate: dto.charge_context.base_rate ?? null,
      rateSlabId: dto.charge_context.rate_slab_id ?? null,
      savingsRateAccountId: dto.charge_context.savings_rate_account_id ?? null,
      penaltyBaseAmount: dto.charge_context.penalty_base_amount ?? null,
      penaltyBasis: dto.charge_context.penalty_basis ?? null,
      defaultPenaltyRate: dto.charge_context.default_penalty_rate ?? null,
      penaltyRateOverride: dto.charge_context.penalty_rate_override ?? null,
      openingSlabId: dto.charge_context.opening_slab_id ?? null,
      overdueDays: dto.charge_context.overdue_days ?? null,
      overdueRate: dto.charge_context.overdue_rate ?? null,
      overdueBaseAmount: dto.charge_context.overdue_base_amount ?? null,
    } : null,
  };
}

export function mapSettlementRequestDto(dto: SettlementRequestDto): SettlementRequest {
  return {
    id: dto.settlement_id,
    savingsAccountId: dto.sb_account_id ?? null,
    penaltyRateOverride: dto.penalty_rate_override ?? null,
    renewalId: dto.renewal_id ?? null,
    renewalAmount: dto.renewal_amount ?? null,
    renewalRate: dto.renewal_roi ?? null,
    renewedMaturityDate: apiDateToIso(dto.renewed_maturity_date) ?? "",
    renewedMaturityAmount: dto.renewed_maturity_amount ?? null,
    payoutAmount: dto.payout_amount ?? null,
    accountId: dto.account_id,
    accountNumber: text(dto.account_no),
    customerName: text(dto.holder_name),
    branchName: text(dto.branch_name),
    status: REQUEST_STATUSES.get(dto.status_cd) ?? "draft",
    settlementType: SETTLEMENT_TYPES.get(dto.settlement_type_cd ?? 0) ?? (dto.renewal_id != null ? "renewal" : "maturity"),
    settlementDate: apiDateToIso(dto.settlement_date) ?? "",
    reason: REASONS.get(dto.reason_cd ?? 0) ?? "",
    closeReason: text(dto.close_reason),
    remarks: text(dto.remarks),
    paymentMode: PAY_MODES.get(dto.pay_mode_cd ?? 0) ?? "",
    beneficiaryAccount: text(dto.beneficiary_account),
    beneficiaryName: text(dto.beneficiary_name),
    ifsc: text(dto.ifsc),
    chequeRef: text(dto.cheque_ref),
    documentName: text(dto.document_name),
    rejectionReason: text(dto.rejection_reason),
    receiptRef: text(dto.receipt_no),
    netPayable: dto.net_payable ?? null,
    quote: [dto.principal_amount, dto.interest_amount, dto.overdue_interest, dto.interest_recovery, dto.penalty_amount, dto.tds_amount, dto.other_deductions, dto.net_payable].every((value) => value != null) ? mapSettlementQuoteDto(dto) : null,
  };
}

export function accountStatusParam(status: AccountStatusFilter | undefined): string | undefined {
  if (!status || status === "all") return undefined;
  return status === "activeMatured" ? "active,matured" : status;
}

export function requestStatusParam(view: "pending" | "settled" | undefined): string | undefined {
  if (view === "settled") return String(REQUEST_STATUS_CD.settled);
  if (view === "pending") {
    return [REQUEST_STATUS_CD.pending, REQUEST_STATUS_CD.approved, REQUEST_STATUS_CD.rejected].join(",");
  }
  return undefined;
}

export function mapSettlementSaveToFields(values: SettlementSaveValues): Record<string, string> {
  const fields: Record<string, string | number | undefined> = {
    settlement_id: values.settlementId,
    account_id: values.accountId,
    status_cd: values.submit ? REQUEST_STATUS_CD.pending : REQUEST_STATUS_CD.draft,
    settlement_type_cd: SETTLEMENT_TYPE_CD[values.settlementType],
    settlement_date: isoDateToApi(values.settlementDate) ?? undefined,
    reason_cd: values.reason ? REASON_CD[values.reason] : undefined,
    close_reason: values.closeReason,
    remarks: values.remarks || undefined,
    pay_mode_cd: values.paymentMode ? PAY_MODE_CD[values.paymentMode] : undefined,
    sb_account_id: values.paymentMode === "savings" ? values.sbAccountId : undefined,
    net_payable: values.netPayable,
    quote_id: values.quoteId,
  };
  return Object.fromEntries(
    Object.entries(fields).flatMap(([key, value]) => (value == null || value === "" ? [] : [[key, String(value)]])),
  );
}
