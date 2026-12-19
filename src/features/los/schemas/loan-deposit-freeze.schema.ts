import { z } from "zod";

const id = z.number().int().positive();
const money = z.number().positive().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001, "Maximum two decimal places");
const moneyInput = z.union([money, z.string().regex(/^\d+(?:\.\d{1,2})?$/).refine((value) => money.safeParse(Number(value)).success)]);
export const queuedDepositFreezeSchema = z.discriminatedUnion("freeze_type_cd", [
  z.object({ deposit_account_id: id, freeze_type_cd: z.literal(1), freeze_amount: moneyInput.optional() }).strict(),
  z.object({ deposit_account_id: id, freeze_type_cd: z.literal(2), freeze_amount: moneyInput }).strict(),
]);
export const queuedDepositFreezesSchema = z.array(queuedDepositFreezeSchema).max(20).refine(
  (rows) => new Set(rows.map((row) => row.deposit_account_id)).size === rows.length,
  "Deposit accounts must be unique",
);

export const depositCandidateQuerySchema = z.object({
  member_id: id,
  branch_id: id.optional(),
  deposit_type_cd: z.union([z.literal(1), z.literal(2)]).optional(),
  page: id.optional(),
  per_page: id.max(50).optional(),
});
export const depositCandidateSchema = z.object({
  deposit_account_id: id,
  account_no: z.string(),
  deposit_type_cd: z.union([z.literal(1), z.literal(2)]),
  scheme_name: z.string(),
  is_primary_holder: z.boolean(),
  savings_available_balance: z.union([z.number().finite(), z.string().regex(/^-?\d+(?:\.\d+)?$/)]).nullable(),
});
export type DepositCandidateQuery = z.infer<typeof depositCandidateQuerySchema>;
export type DepositCandidate = z.infer<typeof depositCandidateSchema>;
export type QueuedDepositFreeze = z.infer<typeof queuedDepositFreezeSchema>;
export const depositFreezeQuerySchema = z.object({ application_id: id.optional(), freeze_id: id.optional(), deposit_account_id: id.optional() }).strict().refine((value) => value.application_id != null || value.freeze_id != null, "application_id or freeze_id is required");
export const depositFreezeAddSchema = z.object({ application_id: id, deposit_account_id: id, freeze_type_cd: id.max(127), freeze_amount: money }).strict();
export const depositFreezeEditSchema = z.object({ freeze_id: id, freeze_type_cd: id.max(127).optional(), freeze_amount: money.optional() }).strict();
// The backend does not yet restrict force to a privileged role.
export const depositFreezeReleaseSchema = z.object({ freeze_id: id, release_reason: z.string().max(100).optional(), force: z.literal(false).optional() }).strict();
export type DepositFreezeQuery = z.infer<typeof depositFreezeQuerySchema>;
