import { z } from "zod";
import {
  GLOBAL_SETTING_GROUP_LIMIT_MAX,
  GLOBAL_SETTING_MAX_INT32,
  type GlobalSetting,
} from "@/features/master/global-settings/types/global-settings.types";

export function isEditableGlobalSetting(id: number): boolean {
  return (id >= 1 && id <= 9) || (id >= 13 && id <= 19) || (id >= 21 && id <= 24);
}

export const globalSettingDtoSchema = z.object({
  id: z.coerce.number().int().positive(),
  purpose: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value == null ? "" : value.trim())),
  value: z.preprocess(
    (value) => typeof value === "string" && /^-?\d+$/.test(value.trim()) ? Number(value) : value,
    z.number().int().min(-2_147_483_648).max(GLOBAL_SETTING_MAX_INT32),
  ),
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
    default_entry_tab: z.number().int().optional(),
  })
  .superRefine((input, ctx) => {
    if (!isEditableGlobalSetting(input.id)) ctx.addIssue({ code: "custom", path: ["id"], message: "This setting is read-only" });
    if (input.id === 1 && ![1, 2, 3, 4].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select a supported language" });
    if ((input.id === 13 || input.id === 15) && input.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "Percentage must be between 0 and 100" });
    if (input.id === 14 && ![1, 2, 3].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select a premature interest method" });
    if (input.id === 16 && ![0, 1].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select enabled or disabled" });
    if (input.id === 17 && ![1, 2, 3].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select a disbursement mode" });
    if (input.id === 18 && ![1, 2].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select a savings destination" });
    if (input.id === 24 && input.value > 9999) ctx.addIssue({ code: "custom", path: ["value"], message: "Group admission fee must be at most 9999" });
    if (input.id === 23 && input.value > 9999) ctx.addIssue({ code: "custom", path: ["value"], message: "Individual admission fee must be at most 9999" });
    if (input.id === 21 && ![1, 2, 3].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select an entry mode" });
    if (input.id === 22 && ![1, 2].includes(input.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Select a default entry tab" });
    if (input.default_entry_tab !== undefined && (input.id !== 21 || input.value !== 3 || ![1, 2].includes(input.default_entry_tab))) ctx.addIssue({ code: "custom", path: ["default_entry_tab"], message: "Default tab requires Both mode" });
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
  | "settlementRate"
  | "settlementMethod"
  | "closureInterest"
  | "groupAdmissionFee"
  | "entryMode"
  | "disbursementDefault"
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
    if (![1, 2, 3, 4].includes(value)) return "invalidLanguage";
    if (allowedLanguageValues && allowedLanguageValues.size > 0) {
      if (!allowedLanguageValues.has(value)) return "invalidLanguage";
    }
  }

  if ((id === 13 || id === 15) && value > 100) return "settlementRate";
  if (id === 14 && ![1, 2, 3].includes(value)) return "settlementMethod";
  if (id === 16 && ![0, 1].includes(value)) return "closureInterest";
  if ((id === 17 && ![1, 2, 3].includes(value)) || (id === 18 && ![1, 2].includes(value))) return "disbursementDefault";
  if ((id === 23 || id === 24) && value > 9999) return "groupAdmissionFee";
  if ((id === 21 && ![1, 2, 3].includes(value)) || (id === 22 && ![1, 2].includes(value))) return "entryMode";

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
