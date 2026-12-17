import { z } from "zod";

export const loanPurposeSaveInputSchema = z.object({
  purposeId: z.number().int().positive().optional(),
  purposeName: z
    .string()
    .trim()
    .min(1, "Purpose name is required")
    .max(150, "Purpose name must be 150 characters or fewer"),
  purpCate: z
    .number()
    .int("Category must be a whole number")
    .min(0, "Category must be between 0 and 127")
    .max(127, "Category must be between 0 and 127")
    .nullable(),
  projectRequired: z.boolean(),
  verificationRequired: z.boolean(),
  isActive: z.boolean(),
});

export type LoanPurposeValidatedInput = z.infer<
  typeof loanPurposeSaveInputSchema
>;
