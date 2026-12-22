import { z } from "zod";
import { UTR_PATTERN } from "../savings-transaction.constants";

function asNumber(value: unknown): unknown {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

const optionalNumber = z.preprocess(asNumber, z.number().nullable());
const optionalInt = z.preprocess(asNumber, z.number().int().nullable());
const requiredInt = z.preprocess(asNumber, z.number().int());
const optionalText = z.string().nullish();
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const savingsTransactionDtoSchema = z
  .object({
    trans_id: requiredInt,
    batch_id: optionalInt.nullish(),
    collection_group_id: optionalInt.nullish(),
    trans_no: optionalText,
    account_id: requiredInt,
    appl_no: optionalText,
    holder_name: optionalText,
    cust_type_cd: optionalInt.nullish(),
    primary_name: optionalText,
    group_name: optionalText,
    member_name: optionalText,
    primary_ref_code: optionalText,
    account_no: optionalInt.nullish(),
    full_account_no: optionalText,
    deposit_type_cd: optionalInt.nullish(),
    deposit_type_desc: optionalText,
    scheme_code: optionalText,
    scheme_name: optionalText,
    trans_date: optionalText,
    effect_date: optionalText,
    trans_mode: optionalText,
    trans_mode_cd: optionalInt.nullish(),
    payment_mode_cd: optionalInt.nullish(),
    utr_no: optionalText,
    trans_mode_desc: optionalText,
    trans_type_cd: requiredInt,
    trans_type_desc: optionalText,
    trans_amount: z.preprocess(asNumber, z.number()),
    balance_after: optionalNumber.nullish(),
    ledger_narration: optionalText,
    branch_name: optionalText,
    fo_name: optionalText,
    remarks: optionalText,
    status_cd: requiredInt,
    status_desc: optionalText,
    created_by: optionalInt.nullish(),
    created_by_name: optionalText,
    created_at: optionalText,
    approved_by_name: optionalText,
    approved_at: optionalText,
    voucher_id: optionalInt.nullish(),
    voucher_no: optionalText,
    voucher_note: optionalText,
  })
  .passthrough();

export const savingsTransactionAddSchema = z
  .object({
    accountId: z.number().int().positive(),
    transTypeCd: z.union([z.literal(1), z.literal(2)]),
    transAmount: z.number().positive().refine((value) => Number.isSafeInteger(Math.round(value * 100)) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, "Amount must have at most two decimal places."),
    transMode: z.enum(["CA", "CQ", "TR", "OL"]).nullable().optional(),
    utrNo: z.preprocess(
      (value) => (typeof value === "string" ? value.trim().toUpperCase() || null : value),
      z
        .string()
        .regex(UTR_PATTERN, "Enter a valid bank transfer reference (up to 25 characters).")
        .nullable()
        .optional(),
    ),
    transDate: ymd.nullable().optional(),
    effectDate: ymd.nullable().optional(),
    foId: z.number().int().positive().nullable().optional(),
    ledgerNarration: z.string().trim().max(75).nullable().optional(),
    remarks: z.string().trim().max(250).nullable().optional(),
  })
  .refine(
    ({ transTypeCd, transMode }) =>
      transTypeCd !== 1 ||
      transMode == null ||
      transMode === "CA" ||
      transMode === "OL",
    {
      path: ["transMode"],
      message: "Deposits only accept Cash (CA) or Bank Transfer (OL).",
    },
  )
  .refine(
    ({ transTypeCd, transMode, utrNo }) =>
      transTypeCd !== 1 || transMode !== "OL" || Boolean(utrNo),
    {
      path: ["utrNo"],
      message: "Bank transfer UTR reference is required.",
    },
  )
  .refine(
    ({ transTypeCd, transMode }) => transTypeCd !== 2 || transMode == null || transMode === "CA",
    { path: ["transMode"], message: "Withdrawals only accept Cash (CA)." },
  );

export const savingsTransactionApproveSchema = z
  .object({
    transId: z.number().int().positive(),
    approve: z.boolean(),
    remarks: z.string().trim().max(200).nullable().optional(),
  })
  .superRefine((value, context) => {
    if (!value.approve && !value.remarks?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["remarks"],
        message: "Rejection reason is required",
      });
    }
  });

const optionalBoolean = z.preprocess((value) => {
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return value;
}, z.boolean().nullable());

export const savingsCustomerAccountSchema = z
  .object({
    account_id: requiredInt,
    full_account_no: optionalText,
    appl_no: optionalText,
    holder_name: optionalText,
    photo_url: optionalText,
    signature_url: optionalText,
    start_date: optionalText,
    deposit_type_cd: optionalInt.nullish(),
    deposit_type_desc: optionalText,
    scheme_code: optionalText,
    scheme_name: optionalText,
    prod_type_desc: optionalText,
    branch_id: optionalInt.nullish(),
    branch_name: optionalText,
    status_cd: optionalInt.nullish(),
    status_desc: optionalText,
    current_balance: optionalNumber.nullish(),
    available_balance: optionalNumber.nullish(),
  })
  .passthrough();

export const savingsCustomerDtoSchema = z
  .object({
    cust_type_cd: optionalInt.nullish(),
    cust_type_desc: optionalText,
    cust_id: requiredInt,
    name: optionalText,
    ref_code: optionalText,
    mobile_no: optionalText,
    member_id: optionalInt.nullish(),
    group_id: optionalInt.nullish(),
    group_name: optionalText,
    group_code: optionalText,
    accounts: z.array(savingsCustomerAccountSchema).nullish(),
  })
  .passthrough();

export const savingsAccountBalanceSchema = z
  .object({
    account_id: requiredInt,
    current_balance: optionalNumber.nullish(),
    available_balance: optionalNumber.nullish(),
    pending_count: optionalInt.nullish(),
    can_deposit: optionalBoolean.nullish(),
    can_withdraw: optionalBoolean.nullish(),
    withdrawable_amount: optionalNumber.nullish(),
    max_partial_withdrawal: optionalNumber.nullish(),
    pending_withdrawals: optionalNumber.nullish(),
    deposit_remaining: optionalNumber.nullish(),
    inst_amount: optionalNumber.nullish(),
    maturity_date: optionalText,
    start_date: optionalText,
    min_balance: optionalNumber.nullish(),
    vouchers_missing: optionalInt.nullish(),
    is_closed: optionalBoolean.nullish(),
    status_cd: optionalInt.nullish(),
    status_desc: optionalText,
  })
  .passthrough();

export const paginationMetaDtoSchema = z.object({
  total: z.preprocess(asNumber, z.number()),
  page: z.preprocess(asNumber, z.number()).optional(),
  per_page: z.preprocess(asNumber, z.number()).optional(),
  last_page: z.preprocess(asNumber, z.number()).optional(),
});
