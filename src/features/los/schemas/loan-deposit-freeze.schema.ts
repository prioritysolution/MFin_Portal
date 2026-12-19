import { z } from "zod";

const id = z.number().int().positive();
const money = z.number().positive().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.00001, "Maximum two decimal places");
export const depositFreezeQuerySchema = z.object({ application_id: id.optional(), freeze_id: id.optional(), deposit_account_id: id.optional() }).strict().refine((value) => value.application_id != null || value.freeze_id != null, "application_id or freeze_id is required");
export const depositFreezeAddSchema = z.object({ application_id: id, deposit_account_id: id, freeze_type_cd: id.max(127), freeze_amount: money }).strict();
export const depositFreezeEditSchema = z.object({ freeze_id: id, freeze_type_cd: id.max(127).optional(), freeze_amount: money.optional() }).strict();
// The backend does not yet restrict force to a privileged role.
export const depositFreezeReleaseSchema = z.object({ freeze_id: id, release_reason: z.string().max(100).optional(), force: z.literal(false).optional() }).strict();
export type DepositFreezeQuery = z.infer<typeof depositFreezeQuerySchema>;
