import { z } from "zod";

const positiveInt = z.coerce.number().int().positive();
const nullableInt = z.preprocess(
  (value) => (value == null || value === "" ? null : value),
  z.coerce.number().int().positive().nullable(),
);
const nullableText = z.string().nullish().transform((value) => value?.trim() || null);

const decimalAmount = z.preprocess(
  (value) => (typeof value === "number" ? value.toFixed(2) : typeof value === "string" ? value.trim() : value),
  z
    .string()
    .regex(/^\d{1,10}(?:\.\d{1,2})?$/, "Enter a non-negative balance up to 9,999,999,999.99 with at most 2 decimal places.")
    .refine((val) => Number.isFinite(Number(val)) && Number(val) >= 0 && Number(val) <= 9999999999.99, {
      message: "Opening balance must be between 0 and 9,999,999,999.99.",
    }),
);

export const balanceTypeSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim().toUpperCase() : value),
  z.enum(["DR", "CR"]),
);

export const openingLedgerRowSchema = z.object({
  id: positiveInt,
  year_id: positiveInt,
  year_name: nullableText,
  start_date: nullableText,
  end_date: nullableText,
  branch_id: positiveInt,
  branch_code: nullableText,
  branch_name: nullableText,
  ledger_id: positiveInt,
  ledger_code: nullableText,
  ledger_name: z.string(),
  ledger_type: z.union([z.number(), z.string()]).nullish().transform((v) => (v == null || v === "" ? null : Number(v))),
  mainhd_id: positiveInt.nullish().transform((v) => v ?? null),
  mainhd_code: nullableText,
  mainhd_name: nullableText,
  categ_id: positiveInt.nullish().transform((v) => v ?? null),
  categ_code: nullableText,
  categ_name: nullableText,
  categy_type: balanceTypeSchema.nullish().transform((v) => v ?? null),
  subledg_id: nullableInt.optional().transform((v) => v ?? null),
  subledg_code: nullableText,
  subledg_name: nullableText,
  open_balance: z.union([z.string(), z.number()]).transform((value) => {
    const num = Number(value);
    return Number.isFinite(num) ? num.toFixed(2) : String(value);
  }),
  balance_type: balanceTypeSchema,
  status: nullableText,
});

export type OpeningLedgerRow = z.infer<typeof openingLedgerRowSchema>;

export const openingLedgerMetaSchema = z.object({
  total: z.coerce.number().int().min(0),
  page: z.coerce.number().int().min(1),
  per_page: z.coerce.number().int().min(1),
  last_page: z.coerce.number().int().min(0).transform((v) => Math.max(1, v)),
  has_more: z.union([z.boolean(), z.literal(0), z.literal(1)]).optional().transform((v) => Boolean(v)),
  saved_count: z.coerce.number().int().min(0).optional(),
  total_debit: z.union([z.string(), z.number()]).optional().transform((v) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n.toFixed(2) : "0.00";
  }),
  total_credit: z.union([z.string(), z.number()]).optional().transform((v) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n.toFixed(2) : "0.00";
  }),
  difference: z.union([z.string(), z.number()]).optional().transform((v) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n.toFixed(2) : "0.00";
  }),
});

export type OpeningLedgerMeta = z.infer<typeof openingLedgerMetaSchema>;

export const openingLedgerListQuerySchema = z.object({
  id: positiveInt.optional(),
  year_id: positiveInt.optional(),
  branch_id: positiveInt.optional(),
  categ_id: positiveInt.optional(),
  mainhd_id: positiveInt.optional(),
  ledger_id: positiveInt.optional(),
  subledg_id: positiveInt.optional(),
  balance_type: balanceTypeSchema.optional(),
  keyword: z.string().trim().max(150).optional(),
  page: positiveInt.default(1),
  per_page: z.coerce.number().int().min(1).max(200).default(50),
});

export type OpeningLedgerListQuery = z.input<typeof openingLedgerListQuerySchema>;

export const openingLedgerAddSchema = z.object({
  year_id: positiveInt.optional(),
  branch_id: positiveInt.optional(),
  ledger_id: positiveInt,
  subledg_id: nullableInt.optional(),
  open_balance: decimalAmount,
  balance_type: balanceTypeSchema.nullish(),
});

export type OpeningLedgerAddInput = z.input<typeof openingLedgerAddSchema>;

export const openingLedgerEditSchema = openingLedgerAddSchema.extend({
  id: positiveInt,
});

export type OpeningLedgerEditInput = z.input<typeof openingLedgerEditSchema>;

export const openingLedgerSaveItemSchema = z.object({
  id: positiveInt.optional(),
  year_id: positiveInt.optional(),
  branch_id: positiveInt.optional(),
  ledger_id: positiveInt,
  subledg_id: nullableInt.optional(),
  open_balance: decimalAmount,
  balance_type: balanceTypeSchema.nullish(),
});

export const openingLedgerSaveInputSchema = z.union([
  z.object({
    year_id: positiveInt.optional(),
    branch_id: positiveInt.optional(),
    items: z.array(openingLedgerSaveItemSchema).min(1).max(200),
  }),
  openingLedgerSaveItemSchema,
]);

export type OpeningLedgerSaveInput = z.input<typeof openingLedgerSaveInputSchema>;

const idsArray = z
  .array(positiveInt)
  .min(1)
  .max(200)
  .refine((items) => new Set(items).size === items.length, {
    message: "Select 1 to 200 distinct rows.",
  });

export const openingLedgerDeleteSchema = z
  .union([
    z.object({ id: positiveInt }),
    z.object({ ids: idsArray }),
  ])
  .transform((value) => ("ids" in value ? value.ids : [value.id]));
