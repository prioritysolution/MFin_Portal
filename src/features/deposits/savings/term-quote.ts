import { z } from "zod";

const money = z.string().regex(/^\d+\.\d{2}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const termQuoteRequestSchema = z.object({
  scheme_id: z.number().int().positive(),
  prod_type_cd: z.number().int().min(1).max(5),
  slab_id: z.number().int().positive(),
  start_date: date,
  tenure: z.number().int().positive(),
  term_cd: z.number().int().min(1).max(4),
  inst_amount: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0),
  inst_no: z.number().int().positive().max(32767).nullable(),
  matu_ins_cd: z.number().int().positive().nullable(),
  tds_deduct: z.boolean(),
});

export const termQuoteSchema = z.object({
  policy_version: z.number().int(),
  scheme_id: z.number().int().positive(), prod_type_cd: z.number().int().positive(), slab_id: z.number().int().positive(),
  tenure: z.number().int().positive(), term_cd: z.number().int().positive(),
  period_yy: z.number().int().nonnegative(), period_mm: z.number().int().nonnegative(), period_dd: z.number().int().nonnegative(),
  start_date: date, maturity_date: date,
  inst_no: z.number().int().positive(), inst_amount: money,
  matu_ins_cd: z.number().int().positive().nullable(), tds_deduct: z.boolean(),
  amounts_before_tax: z.boolean(), interest_rate: money,
  interest_type_cd: z.number().int(), interest_type_desc: z.string(),
  interest_payout_cd: z.number().int(), interest_payout_desc: z.string(),
  principal_amount: money, total_interest: money, interest_per_payout: money.nullable(),
  scheduled_interest_before_maturity: money, interest_at_maturity: money, maturity_amount: money,
  payout_count: z.number().int().nonnegative(),
  payouts: z.array(z.object({ due_date: date, amount: money })),
  quote_token: z.string().min(1).max(256),
});

export type TermQuoteRequest = z.infer<typeof termQuoteRequestSchema>;
export type TermQuote = z.infer<typeof termQuoteSchema>;
export const confirmedTermSchema = termQuoteSchema.omit({ quote_token: true, payouts: true }).partial();
export type ConfirmedTerm = z.infer<typeof confirmedTermSchema>;
