import { z } from "zod";

function asNumber(value: unknown): unknown {
  if (value == null || value === "") return null;
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function asBoolean(value: unknown): unknown {
  if (value === 1 || value === "1" || value === "true" || value === "Y") return true;
  if (value === 0 || value === "0" || value === "false" || value === "N") return false;
  return value;
}

function asCodeList(value: unknown): unknown {
  if (value == null || value === "") return [];
  if (typeof value === "string") return value.split(",").map((item) => item.trim());
  return value;
}

const optionalNumber = z.preprocess(asNumber, z.number().nullable()).nullish();
const optionalInt = z.preprocess(asNumber, z.number().int().nullable()).nullish();
const requiredInt = z.preprocess(asNumber, z.number().int());
const optionalText = z.string().nullish();
const optionalBoolean = z.preprocess(asBoolean, z.boolean().nullable()).nullish();
const codeList = z.preprocess(asCodeList, z.array(z.preprocess(asNumber, z.number().int())));
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const misDtoSchema = z
  .object({
    monthly_interest: optionalNumber,
    last_paid_date: optionalText,
    total_interest_paid: optionalNumber,
    unpaid_installments: optionalInt,
    pending_interest: optionalNumber,
    recoverable_excess: optionalNumber,
  })
  .passthrough();

export const settlementAccountDtoSchema = z
  .object({
    account_id: requiredInt,
    account_no: z.union([z.string(), z.number()]).nullish(),
    cust_id: optionalInt,
    cust_ref_code: optionalText,
    holder_name: optionalText,
    kyc_status: optionalText,
    op_mode_cd: optionalInt,
    branch_id: optionalInt,
    branch_name: optionalText,
    scheme_type: optionalText,
    scheme_name: optionalText,
    scheme_code: optionalText,
    prod_type_desc: optionalText,
    maturity_instruction_cd: optionalInt,
    is_renewable: optionalBoolean,
    confirmed_terms: z.record(z.string(), z.unknown()).nullish(),
    opening_slab: z.record(z.string(), z.unknown()).nullish(),
    period_yy: optionalInt,
    period_mm: optionalInt,
    period_dd: optionalInt,
    inst_no: optionalInt,
    payout_savings_accounts: z.array(z.object({
      account_id: requiredInt,
      account_no: z.union([z.string(), z.number()]).nullish(),
      full_account_no: z.union([z.string(), z.number()]).nullish(),
      holder_name: optionalText,
      name: optionalText,
    })).nullish(),
    account_status: optionalText,
    principal_amount: optionalNumber,
    roi: optionalNumber,
    start_date: optionalText,
    opening_date: optionalText,
    current_balance: optionalNumber,
    maturity_amount: optionalNumber,
    elapsed_days: optionalInt,
    elapsed_months: optionalInt,
    lock_end_date: optionalText,
    default_settlement_date: optionalText,
    server_datetime: optionalText,
    maturity_date: optionalText,
    period_months: optionalInt,
    payout_type: optionalText,
    eligible: optionalBoolean,
    restriction: optionalText,
    permitted_types: codeList.nullish(),
    payment_methods: codeList.nullish(),
    sb_account_id: optionalInt,
    sb_account_no: z.union([z.string(), z.number()]).nullish(),
    sb_holder_name: optionalText,
    mis: misDtoSchema.nullish(),
  })
  .passthrough();

export const settlementQuoteDtoSchema = z
  .object({
    quote_id: optionalText,
    warning: optionalText,
    settlement_date: optionalText,
    settlement_type_cd: optionalInt,
    valid_till: optionalText,
    principal_amount: optionalNumber,
    interest_amount: optionalNumber,
    overdue_interest: optionalNumber,
    interest_recovery: optionalNumber,
    penalty_amount: optionalNumber,
    tds_amount: optionalNumber,
    other_deductions: optionalNumber,
    net_payable: optionalNumber,
    applied_slab: z.record(z.string(), z.unknown()).nullish(),
    charge_context: z.object({
      slab_id: optionalInt,
      band_id: optionalInt,
      revision: optionalInt,
      charge_id: optionalInt,
      penalty_rate: optionalNumber,
      interest_method: optionalInt,
      interest_method_desc: optionalText,
      base_rate: optionalNumber,
      rate_slab_id: optionalInt,
      savings_rate_account_id: optionalInt,
      penalty_base_amount: optionalNumber,
      penalty_basis: optionalText,
      default_penalty_rate: optionalNumber,
      penalty_rate_override: optionalNumber,
      opening_slab_id: optionalInt,
      overdue_days: optionalInt,
      overdue_rate: optionalNumber,
      overdue_base_amount: optionalNumber,
      renewal_amount: optionalNumber,
      payout_amount: optionalNumber,
      renewal_terms: z.record(z.string(), z.unknown()).nullish(),
    }).nullish(),
  })
  .passthrough();

export const settlementRequestDtoSchema = settlementQuoteDtoSchema
  .extend({
    settlement_id: requiredInt,
    account_id: requiredInt,
    account_no: z.union([z.string(), z.number()]).nullish(),
    holder_name: optionalText,
    branch_name: optionalText,
    status_cd: requiredInt,
    settlement_type_cd: optionalInt,
    settlement_date: optionalText,
    reason_cd: optionalInt,
    close_reason: optionalText,
    remarks: optionalText,
    pay_mode_cd: optionalInt,
    beneficiary_account: optionalText,
    beneficiary_name: optionalText,
    ifsc: optionalText,
    cheque_ref: optionalText,
    document_name: optionalText,
    rejection_reason: optionalText,
    receipt_no: optionalText,
    sb_account_id: optionalInt,
    penalty_rate_override: optionalNumber,
    renewal_id: optionalInt,
    renewal_amount: optionalNumber,
    renewal_roi: optionalNumber,
    renewed_maturity_date: optionalText,
    renewed_maturity_amount: optionalNumber,
    payout_amount: optionalNumber,
  })
  .passthrough();

export const settlementAccountDetailDtoSchema = z
  .object({
    account: settlementAccountDtoSchema,
    open_request: settlementRequestDtoSchema.nullish(),
    settled_request: settlementRequestDtoSchema.nullish(),
    default_settlement_date: optionalText,
    server_datetime: optionalText,
    can_override_penalty_rate: optionalBoolean,
    can_settle_during_lock: optionalBoolean,
  })
  .passthrough();

export const paginationMetaDtoSchema = z.object({
  total: z.preprocess(asNumber, z.number()),
  page: z.preprocess(asNumber, z.number()).optional(),
  per_page: z.preprocess(asNumber, z.number()).optional(),
  last_page: z.preprocess(asNumber, z.number()).optional(),
});

const settlementType = z.enum(["maturity", "premature", "renewal"]);
const penaltyOverride = z.number().min(0).max(100).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8).optional();

export const settlementCalculateSchema = z.object({
  penaltyRateOverride: penaltyOverride,
  accountId: z.number().int().positive(),
  settlementType,
  settlementDate: ymd.optional(),
});

const optionalField = (max: number) => z.string().trim().max(max).optional();

export const settlementSaveSchema = z
  .object({
    penaltyRateOverride: penaltyOverride,
    settlementId: z.number().int().positive().optional(),
    accountId: z.number().int().positive(),
    submit: z.boolean(),
    settlementType,
    settlementDate: ymd,
    reason: z.enum(["customer", "financial", "other"]).optional(),
    closeReason: z.string().trim().min(1).max(150).optional(),
    remarks: optionalField(250),
    paymentMode: z.enum(["savings", "neft", "cheque", "cash"]).optional(),
    sbAccountId: z.number().int().positive().optional(),
    beneficiaryAccount: z
      .string()
      .trim()
      .regex(/^[0-9A-Za-z-]{0,30}$/)
      .optional(),
    beneficiaryName: optionalField(100),
    ifsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^([A-Z]{4}0[A-Z0-9]{6})?$/)
      .optional(),
    chequeRef: optionalField(30),
    netPayable: z.number().nonnegative().optional(),
    quoteId: optionalField(60),
  })
  .superRefine((value, context) => {
    if (!value.closeReason && !value.reason) {
      context.addIssue({ code: "custom", path: ["closeReason"], message: "Reason is required" });
    }
    if (!value.submit) return;
    const need = (path: keyof typeof value, ok: boolean) => {
      if (!ok) context.addIssue({ code: "custom", path: [path], message: "Required" });
    };
    if (value.settlementType === "renewal") {
      need("paymentMode", value.paymentMode == null || value.paymentMode === "cash" || value.paymentMode === "savings");
    } else {
      need("paymentMode", value.paymentMode != null);
    }
    need("netPayable", value.netPayable != null);
    need("quoteId", Boolean(value.quoteId));
    if (value.paymentMode === "savings") need("sbAccountId", value.sbAccountId != null);
    if (value.paymentMode === "neft") {
      need("beneficiaryAccount", Boolean(value.beneficiaryAccount));
      need("ifsc", Boolean(value.ifsc));
    }
    if (value.paymentMode === "cheque") need("chequeRef", Boolean(value.chequeRef));
  });

export const settlementActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), settlementId: z.number().int().positive() }),
  z.object({
    action: z.literal("reject"),
    settlementId: z.number().int().positive(),
    reason: z.string().trim().min(1).max(250),
  }),
  z.object({ action: z.literal("post"), settlementId: z.number().int().positive() }),
]);

export type SettlementAccountDto = z.infer<typeof settlementAccountDtoSchema>;
export type SettlementQuoteDto = z.infer<typeof settlementQuoteDtoSchema>;
export type SettlementRequestDto = z.infer<typeof settlementRequestDtoSchema>;
export type SettlementSaveValues = z.infer<typeof settlementSaveSchema>;
