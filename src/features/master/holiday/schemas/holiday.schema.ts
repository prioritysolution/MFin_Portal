import { z } from "zod";
import {
  HOLIDAY_TYPE_MAX,
  HOLIDAY_TYPE_MIN,
  HOLIDAY_YEAR_MAX,
  HOLIDAY_YEAR_MIN,
} from "@/features/master/holiday/types/holiday.types";

function isValidYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return false;
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

const ymdSchema = z
  .string()
  .trim()
  .refine(isValidYmd, { message: "Select a valid date" });

const nullableIntSchema = z
  .union([z.coerce.number().int(), z.null()])
  .optional()
  .transform((value) =>
    value == null || !Number.isFinite(value) ? null : value,
  );

export const holidayDtoSchema = z.object({
  id: z.coerce.number().int().positive(),
  year: nullableIntSchema,
  holiday_date: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value == null ? "" : value.trim())),
  purpose: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value == null ? "" : value)),
  holi_type: nullableIntSchema,
  holi_type_desc: z
    .union([z.string(), z.null()])
    .optional()
    .transform((value) => (value == null || value === "" ? null : value)),
});

export const paginationMetaDtoSchema = z.object({
  total: z.number(),
  page: z.number(),
  per_page: z.number(),
  last_page: z.number(),
  has_more: z.boolean(),
});

export const holidaySaveInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    year: z
      .number()
      .int()
      .min(HOLIDAY_YEAR_MIN, { message: "Select a valid calendar year" })
      .max(HOLIDAY_YEAR_MAX, { message: "Select a valid calendar year" }),
    holidayDate: ymdSchema,
    purpose: z
      .string()
      .trim()
      .min(1, { message: "Purpose is required" })
      .max(100, { message: "Purpose must be at most 100 characters" }),
    holiType: z
      .number()
      .int()
      .min(HOLIDAY_TYPE_MIN, { message: "Select a valid holiday type" })
      .max(HOLIDAY_TYPE_MAX, { message: "Select a valid holiday type" })
      .optional(),
  })
  .superRefine((value, ctx) => {
    const dateYear = Number(value.holidayDate.slice(0, 4));
    if (dateYear !== value.year) {
      ctx.addIssue({
        code: "custom",
        path: ["holidayDate"],
        message: `Holiday date must fall within ${value.year}`,
      });
    }
  });

export type HolidaySaveInputParsed = z.infer<typeof holidaySaveInputSchema>;

export const holidayCopyNextYearInputSchema = z.object({
  id: z
    .number()
    .int()
    .positive({ message: "Valid holiday ID is required" }),
});
