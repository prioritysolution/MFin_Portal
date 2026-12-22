import { z } from "zod";
const boolish = z.union([z.boolean(), z.literal(0), z.literal(1), z.literal("0"), z.literal("1")]).transform((value) => value === true || value === 1 || value === "1");
const nullableCode = z.coerce.number().int().positive().nullable();
export const makerCheckerDtoSchema = z.object({
  id: z.coerce.number().int().positive(), vouch_type_cd: z.coerce.number().int().positive(),
  voucher_mode_cd: nullableCode, trans_source: nullableCode, approval_policy_cd: z.coerce.number().int().positive(),
  threshold_amt: z.union([z.string(), z.number()]).transform(String), checker_role_id: nullableCode, is_active: boolish,
  vouch_type_desc: z.string().nullish(), voucher_mode_desc: z.string().nullish(), trans_source_desc: z.string().nullish(),
  approval_policy_desc: z.string().nullish(), checker_role_name: z.string().nullish(), created_by: z.coerce.number().nullish(),
  created_at: z.string().nullish(), updated_by: z.coerce.number().nullish(), updated_at: z.string().nullish(),
});
export const paginationMetaDtoSchema = z.object({ total: z.number(), page: z.number(), per_page: z.number(), last_page: z.number(), has_more: z.boolean() });
export const makerCheckerCreateInputSchema = z.object({
  voucherType: z.number().int().positive(), voucherMode: z.number().int().positive().nullable(), transSource: z.number().int().positive().nullable(),
  approvalPolicy: z.number().int().min(1).max(3), thresholdAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  checkerRoleId: z.number().int().positive().nullable(), isActive: z.boolean().optional(),
}).superRefine((value, ctx) => {
  if (value.approvalPolicy === 3 && !/[1-9]/.test(value.thresholdAmount)) ctx.addIssue({ code: "custom", path: ["thresholdAmount"], message: "Enter a positive threshold" });
  if (value.approvalPolicy !== 3 && /[1-9]/.test(value.thresholdAmount)) ctx.addIssue({ code: "custom", path: ["thresholdAmount"], message: "Threshold must be zero" });
  if (value.approvalPolicy !== 1 && value.checkerRoleId == null) ctx.addIssue({ code: "custom", path: ["checkerRoleId"], message: "Select a checker role" });
});
export const makerCheckerUpdateInputSchema = makerCheckerCreateInputSchema.safeExtend({ id: z.number().int().positive() });
