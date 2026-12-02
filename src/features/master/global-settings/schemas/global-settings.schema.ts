import { z } from "zod";
import {
  GLOBAL_SETTING_GROUP_LIMIT_MAX,
  GLOBAL_SETTING_MAX_INT32,
  type GlobalSetting,
} from "@/features/master/global-settings/types/global-settings.types";

export const globalSettingDtoSchema = z.object({
  id: z.coerce.number().int().positive(),
  purpose: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value == null ? "" : value.trim())),
  value: z.coerce
    .number()
    .int()
    .min(0)
    .max(GLOBAL_SETTING_MAX_INT32),
});

export const globalSettingLanguageDtoSchema = z.object({
  value: z.coerce.number().int().positive(),
  code: z.string().trim().min(1),
  name: z.string().trim().min(1),
});

export const globalSettingUpdateInputSchema = z
  .object({
    id: z.number().int().positive({ message: "Valid setting ID is required" }),
    value: z
      .number()
      .int("Enter a whole number")
      .min(0, "Value cannot be negative")
      .max(
        GLOBAL_SETTING_MAX_INT32,
        `Value must be at most ${GLOBAL_SETTING_MAX_INT32}`,
      ),
  })
  .superRefine((input, ctx) => {
    if (
      (input.id === 3 || input.id === 4) &&
      input.value > GLOBAL_SETTING_GROUP_LIMIT_MAX
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: `Group member limits must be at most ${GLOBAL_SETTING_GROUP_LIMIT_MAX}`,
      });
    }
    if (input.id === 5 && input.value <= 0) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "Share face value must be greater than 0",
      });
    }
  });

export type GlobalSettingValidationReason =
  | "invalidInt"
  | "invalidLanguage"
  | "groupMax127"
  | "groupMinExceedsMax"
  | "shareFacePositive"
  | "shareMaxBelowMin";

/** Validate per-ID and cross-row constraints matching `GlobalSettingsUpdate`. */
export function validateGlobalSettingValue(
  id: number,
  value: number,
  peers: readonly Pick<GlobalSetting, "id" | "value">[],
  allowedLanguageValues?: ReadonlySet<number>,
): GlobalSettingValidationReason | null {
  if (
    !Number.isInteger(value) ||
    value < 0 ||
    value > GLOBAL_SETTING_MAX_INT32
  ) {
    return "invalidInt";
  }

  if (id === 1) {
    if (allowedLanguageValues && allowedLanguageValues.size > 0) {
      if (!allowedLanguageValues.has(value)) return "invalidLanguage";
    } else if (value < 1) {
      return "invalidLanguage";
    }
  }

  if (id === 3 || id === 4) {
    if (value > GLOBAL_SETTING_GROUP_LIMIT_MAX) return "groupMax127";
    const peerId = id === 3 ? 4 : 3;
    const peerValue = peers.find((item) => item.id === peerId)?.value ?? 0;
    const minVal = id === 3 ? value : peerValue;
    const maxVal = id === 4 ? value : peerValue;
    if (minVal > 0 && maxVal > 0 && minVal > maxVal) {
      return "groupMinExceedsMax";
    }
  }

  if (id === 5 && value <= 0) {
    return "shareFacePositive";
  }

  if (id === 6 || id === 7) {
    const peerId = id === 6 ? 7 : 6;
    const peerValue = peers.find((item) => item.id === peerId)?.value ?? 0;
    const minShares = id === 6 ? value : peerValue;
    const maxShares = id === 7 ? value : peerValue;
    if (maxShares > 0 && maxShares < minShares) {
      return "shareMaxBelowMin";
    }
  }

  return null;
}
