import { z } from "zod";

const recommendation = z.enum(["approve", "conditional", "revision", "reject"]);
const money = z.number().finite().positive().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(value * 100) * 2));
export const creditAssessmentRequestSchema = z.object({
  application_id: z.number().int().positive(),
  recommendation_cd: recommendation,
  assessment_notes: z.string().trim().min(1).max(1000),
  recommended_amount: money.nullable().optional(),
  recommended_tenure: z.number().int().min(1).max(600).nullable().optional(),
  conditions: z.array(z.string().trim().min(1).max(250)).max(20).nullable().optional(),
}).strict();

// Old audit payloads may have missing fields; audit_id remains the identity.
export const creditAssessmentHistoryRowSchema = z.object({
  audit_id: z.number().int().positive(),
  application_id: z.number().int().positive(),
  user_id: z.number().int().nullable().optional(),
  created_at: z.string().nullable().optional(),
  assessment_ref: z.string().nullable().optional(),
  recommendation_cd: z.string().nullable().optional(),
  recommended_amount: z.number().finite().nullable().optional(),
  recommended_tenure: z.number().int().nullable().optional(),
  assessment_notes: z.string().nullable().optional(),
  conditions: z.array(z.string()).nullable().optional(),
  assessed_by: z.number().int().nullable().optional(),
  assessed_at: z.string().nullable().optional(),
  eligibility_snapshot: z.record(z.string(), z.unknown()).nullable().optional(),
}).passthrough();
export const creditAssessmentPageSchema = z.object({
  items: z.array(creditAssessmentHistoryRowSchema),
  meta: z.object({total:z.number().int().nonnegative(), page:z.number().int().positive(), per_page:z.number().int().positive(), last_page:z.number().int().positive(), has_more:z.boolean()}),
});
export type CreditAssessmentRequest = z.infer<typeof creditAssessmentRequestSchema>;
export type CreditAssessmentHistoryRow = z.infer<typeof creditAssessmentHistoryRowSchema>;
export type CreditAssessmentPage = z.infer<typeof creditAssessmentPageSchema>;
