import { z } from "zod";

const recommendation = z.enum(["approve", "conditional", "revision", "reject"]);
export type CreditRecommendationCode = z.infer<typeof recommendation>;
const decimal = z.union([z.number(), z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/).transform(Number)]);
const money = z.number().finite().positive().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(value * 100) * 2));
export const creditAssessmentRequestSchema = z.object({
  application_id: z.number().int().positive(),
  recommendation_cd: recommendation,
  assessment_notes: z.string().trim().min(1).max(1000),
  recommended_amount: decimal.pipe(money).nullable().optional(),
  recommended_tenure: z.number().int().min(1).max(600).nullable().optional(),
  conditions: z.array(z.string().trim().min(1).max(250)).max(20).nullable().optional(),
}).strict();

// The assessment reference identifies new records. Older rows use the audit ID.
export const creditAssessmentHistoryRowSchema = z.object({
  audit_id: z.number().int().positive().nullish(),
  application_id: z.number().int().positive(),
  user_id: z.number().int().nullable().optional(),
  inspection_id: z.number().int().positive().nullable().optional(),
  created_at: z.string().nullable().optional(),
  assessment_ref: z.string().trim().min(1).nullish(),
  recommendation_cd: z.string().nullable().optional(),
  recommended_amount: decimal.nullish(),
  recommended_tenure: z.number().int().nullable().optional(),
  assessment_notes: z.string().nullable().optional(),
  conditions: z.array(z.string()).nullable().optional(),
  assessed_by: z.number().int().nullable().optional(),
  assessed_at: z.string().nullable().optional(),
  eligibility_snapshot: z.record(z.string(), z.unknown()).nullable().optional(),
}).passthrough().refine((row) => row.assessment_ref != null || row.audit_id != null, "Assessment reference or audit ID is required");
export const creditAssessmentPageSchema = z.object({
  items: z.array(creditAssessmentHistoryRowSchema),
  meta: z.object({total:z.number().int().nonnegative(), page:z.number().int().positive(), per_page:z.number().int().positive(), last_page:z.number().int().positive(), has_more:z.boolean()}),
});
export type CreditAssessmentRequest = z.infer<typeof creditAssessmentRequestSchema>;
export type CreditAssessmentHistoryRow = z.infer<typeof creditAssessmentHistoryRowSchema>;
export type CreditAssessmentPage = z.infer<typeof creditAssessmentPageSchema>;

export function creditAssessmentIdentity(row: CreditAssessmentHistoryRow): string | number {
  return row.assessment_ref ?? row.audit_id!;
}
