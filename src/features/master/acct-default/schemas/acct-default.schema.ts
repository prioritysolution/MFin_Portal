import { z } from "zod";

const nullableBoolish = z
  .union([
    z.boolean(),
    z.literal(0),
    z.literal(1),
    z.literal("0"),
    z.literal("1"),
    z.literal("true"),
    z.literal("false"),
    z.null(),
  ])
  .optional()
  .transform((value): boolean | null => {
    if (value == null) return null;
    if (value === true || value === 1 || value === "1" || value === "true") {
      return true;
    }
    return false;
  });

const nullableNumber = z
  .union([z.coerce.number().int(), z.null()])
  .optional()
  .transform((value) =>
    value == null || !Number.isFinite(value) || value <= 0 ? null : value,
  );

const nullableText = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value == null) return null;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  });

export const acctDefaultDtoSchema = z.object({
  id: z.coerce.number().int().positive(),
  purpose: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value == null ? "" : value.trim())),
  ledger_id: nullableNumber,
  ledger_code: nullableText,
  ledger_name: nullableText,
  ledger_is_active: nullableBoolish,
  is_active: nullableBoolish,
});

export const acctDefaultUpdateInputSchema = z
  .object({
    id: z.number().int().positive({ message: "Valid setting ID is required" }),
    ledgerId: z
      .union([z.number().int().positive(), z.null()])
      .optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.ledgerId === undefined && value.isActive === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Provide ledgerId, isActive, or both",
      });
    }
  });
