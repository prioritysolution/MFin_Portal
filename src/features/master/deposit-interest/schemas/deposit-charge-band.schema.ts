import { z } from "zod";

const amount = z.preprocess(
  (v) => (typeof v === "number" ? v.toFixed(2) : typeof v === "string" ? v.trim() : v),
  z.string().regex(/^\d{1,14}(?:\.\d{1,2})?$/),
);

const id = z.number().int().positive().safe();
const ids = z
  .array(id)
  .max(200)
  .refine((items) => new Set(items).size === items.length, "Duplicate charges");

const cents = (value: string) => {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt(fraction.slice(0, 2).padEnd(2, "0"));
};

export const bandListQuerySchema = z.object({
  scheme_id: z.number().int().positive().safe().optional(),
  slab_id: z.number().int().positive().safe().optional(),
  band_id: z.number().int().positive().safe().optional(),
  is_active: z.union([z.literal(0), z.literal(1)]).optional(),
  page: z.number().int().positive().default(1),
  per_page: z.number().int().min(1).max(200).default(50),
});

export const bandWriteSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("add"),
      scheme_id: id.optional(),
      slab_id: id.optional(),
      min_amount: amount,
      max_amount: amount.nullish(),
      charge_ids: ids,
    })
    .superRefine((v, ctx) => {
      if (Boolean(v.scheme_id) === Boolean(v.slab_id)) {
        ctx.addIssue({
          code: "custom",
          path: ["slab_id"],
          message: "Choose exactly one scope",
        });
      }
      if (
        v.max_amount &&
        /^\d{1,14}(?:\.\d{1,2})?$/.test(v.min_amount) &&
        /^\d{1,14}(?:\.\d{1,2})?$/.test(v.max_amount) &&
        cents(v.max_amount) < cents(v.min_amount)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["max_amount"],
          message: "Maximum must not be less than minimum",
        });
      }
    }),
  z.object({
    action: z.literal("edit"),
    band_id: id,
    revision: id,
    charge_ids: ids,
  }),
  z.object({
    action: z.literal("status"),
    band_id: id,
    revision: id,
    charge_id: id.optional(),
    is_active: z.boolean(),
  }),
]);

const bool = z.preprocess(
  (v) => (v === 1 || v === "1" || v === true ? true : v === 0 || v === "0" || v === false ? false : v),
  z.boolean(),
);
const int = z.preprocess(
  (v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v),
  id,
);
const number = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
  z.number(),
);

export const bandRowSchema = z
  .object({
    id: int.nullish(),
    band_id: int,
    slab_id: int.nullish(),
    scheme_id: int,
    scheme_code: z.string().nullish(),
    scheme_name: z.string().nullish(),
    slab_is_active: bool.nullish(),
    min_amount: amount,
    max_amount: amount.nullish(),
    band_is_active: bool,
    revision: int,
    charge_id: int.nullish(),
    charge_name: z.string().nullish(),
    charge_rate: number.nullish(),
    figure_cd: number.nullish(),
    figure_desc: z.string().nullish(),
    charge_is_active: bool.nullish(),
    is_active: bool.nullish(),
  })
  .passthrough();

export const bandResultSchema = z.object({
  band_id: int,
  scheme_id: int,
  slab_id: int.nullish(),
  min_amount: amount,
  max_amount: amount.nullish(),
  band_is_active: bool,
  revision: int,
  active_charge_ids: z.array(int).nullish().transform((v) => v ?? []),
});

export type BandRow = z.infer<typeof bandRowSchema>;
export type BandWrite = z.infer<typeof bandWriteSchema>;
export type BandListQuery = z.input<typeof bandListQuerySchema>;
