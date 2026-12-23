import { z } from "zod";
import { apiDateToIso } from "@/lib/date-format";

const money = z.union([z.string(), z.number()]).transform(String).pipe(z.string().max(20).regex(/^\d+(?:\.\d{1,2})?$/));
const amount = (max: bigint) => money.refine((value) => {
  if (value.length > 20 || !/^\d+(?:\.\d{1,2})?$/.test(value)) return false;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2)) <= max;
});
export const isWholeCount = (value: string) => /^\d+(?:\.0{1,2})?$/.test(value);
const blankToNull = (value: unknown) =>
  value === "" || value === undefined ? null : value;
const nonPositiveToNull = (value: unknown) => {
  if (value === "" || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) && num <= 0 ? null : value;
};
const flag = z.union([z.boolean(), z.literal(0), z.literal(1), z.literal("0"), z.literal("1")]).transform((value) => value === true || value === 1 || value === "1");
const nullableFlag = z.preprocess(blankToNull, flag.nullish());
const nullableMoney = z.preprocess(
  blankToNull,
  z.union([z.string().regex(/^-?\d+(?:\.\d+)?$/), z.number().finite()]).nullish().transform((value) => value == null ? null : String(value)),
);
export const agentCommissionRowSchema = z.object({
  setup_id: z.coerce.number().int().positive(), comm_purpose: z.string().nullish().transform((v) => v ?? ""),
  commission_rate: nullableMoney, fig_type_cd: z.preprocess(nonPositiveToNull, z.coerce.number().int().positive().nullish()), fig_type_desc: z.string().nullish(),
  measurement_cd: z.preprocess(nonPositiveToNull, z.coerce.number().int().positive().nullish()), measurement_desc: z.string().nullish(),
  business_target: nullableMoney, min_figure_achive: nullableMoney, is_applicable: nullableFlag,
  effective_from: z.string().nullish().transform(apiDateToIso), is_active: flag, created_by: z.union([z.number(), z.string()]).nullish(), created_at: z.string().nullish(),
});
export const agentCommissionEditSchema = z.object({
  setup_id: z.number().int().positive(), commission_rate: amount(BigInt("999999")),
  fig_type_cd: z.number().int().positive(), measurement_cd: z.number().int().positive().nullish(), business_target: amount(BigInt("999999999999")),
  min_figure_achive: amount(BigInt("999999999999")), is_applicable: z.boolean(),
  effective_from: z.iso.date(), is_active: z.boolean(),
}).superRefine((value, ctx) => {
  if (value.measurement_cd !== 2) return;
  for (const field of ["business_target", "min_figure_achive"] as const) {
    if (!isWholeCount(value[field])) ctx.addIssue({ code: "custom", path: [field], message: "Count must be a whole number" });
  }
});
export type AgentCommission = z.infer<typeof agentCommissionRowSchema>;
export type AgentCommissionEdit = z.infer<typeof agentCommissionEditSchema>;
export type AgentCommissionList = { items: AgentCommission[]; meta: { page: number; perPage: number; total: number; lastPage: number } };
