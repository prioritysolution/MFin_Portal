import { z } from "zod";
import {
  FIGURE_FIXED_OPT_CODE,
  FIGURE_PERCENT_OPT_CODE,
  isDepositThresholdChargeType,
} from "../constants";

const MONEY_MAX = 999999.99;
const PERIOD_DAYS_MAX = 32767;

function atMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

const moneySchema = z
  .number()
  .min(0)
  .max(MONEY_MAX)
  .refine(atMostTwoDecimals, { message: "At most 2 decimal places" });

export const chargeSetupSaveInputSchema = z
  .object({
    chargeId: z.number().int().positive().optional(),
    chargeName: z.string().trim().min(1).max(100),
    chargeType: z.number().int().min(0).nullable().optional(),
    chargeRate: moneySchema.optional(),
    figureCd: z.number().int().positive().optional(),
    maxAmount: moneySchema.nullable().optional(),
    minBalance: moneySchema.nullable().optional(),
    periodBased: z.number().int().min(1).max(PERIOD_DAYS_MAX).nullable().optional(),
    taxPercent: z
      .number()
      .min(0)
      .max(100)
      .refine(atMostTwoDecimals, { message: "At most 2 decimal places" })
      .optional(),
    duringCd: z.number().int().positive(),
    chargesGl: z.number().int().positive().nullable().optional(),
    isRefundable: z.boolean().optional(),
    isAdjustable: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.figureCd === FIGURE_PERCENT_OPT_CODE &&
      data.chargeRate != null &&
      data.chargeRate > 100
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Percentage rate cannot exceed 100",
        path: ["chargeRate"],
      });
    }

    const isThresholdType = isDepositThresholdChargeType(data.chargeType);

    if (
      !isThresholdType &&
      data.figureCd === FIGURE_FIXED_OPT_CODE &&
      data.maxAmount != null &&
      data.chargeRate != null &&
      data.maxAmount < data.chargeRate
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Max amount cannot be less than the fixed charge rate",
        path: ["maxAmount"],
      });
    }

    if ((data.chargeRate == null) !== (data.figureCd == null)) {
      ctx.addIssue({
        code: "custom",
        message: "Rate and figure are required together",
        path: ["chargeRate"],
      });
    }

    if (isThresholdType) {
      const isCreate = data.chargeId == null;
      if (data.minBalance === null || (isCreate && data.minBalance === undefined)) {
        ctx.addIssue({
          code: "custom",
          message: "Minimum balance is required for inactive and dormant charges",
          path: ["minBalance"],
        });
      }
      if (data.periodBased === null || (isCreate && data.periodBased === undefined)) {
        ctx.addIssue({
          code: "custom",
          message: "Based on Period in days is required for inactive and dormant charges",
          path: ["periodBased"],
        });
      }
    }
  });

export const paginationMetaDtoSchema = z.object({
  total: z.number().optional(),
  page: z.number().optional(),
  per_page: z.number().optional(),
  last_page: z.number().optional(),
  has_more: z.boolean().optional(),
});
