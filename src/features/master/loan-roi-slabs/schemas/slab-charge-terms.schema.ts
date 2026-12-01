import { z } from "zod";

const amount = z.number().finite().min(0).max(999999.99).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6);
export const slabChargeTermsSchema = z.object({
  chargeId: z.number().int().positive(),
  figureCd: z.union([z.literal(1), z.literal(2)]),
  chargeRate: amount,
  maxAmount: amount.nullable(),
  taxPercent: amount.refine((value) => value <= 100),
}).refine((value) => value.figureCd !== 2 || value.chargeRate <= 100)
  .refine((value) => value.figureCd !== 1 || value.maxAmount == null || value.maxAmount >= value.chargeRate);
export type SlabChargeTerms = z.infer<typeof slabChargeTermsSchema>;
