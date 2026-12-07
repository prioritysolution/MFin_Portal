import { z } from "zod";

const id = z.number().int().positive();
const apiId = z.coerce.number().int().positive();
const decimal = z
  .union([z.string().trim().regex(/^-?\d+(?:\.\d+)?$/), z.number()])
  .transform(Number)
  .pipe(z.number().finite());

export const groupCollectionTypeSchema = z.union([z.literal(1), z.literal(2)]);
export const groupCollectionIdSchema = z.string().regex(/^\d+$/).transform(Number).pipe(id);

export const groupCollectionInputSchema = z.object({
  groupId: id,
  requestId: z.uuid(),
  transactionType: groupCollectionTypeSchema,
  mode: z.enum(["CA", "CQ", "TR", "OL"]).optional(),
  transDate: z.iso.date().optional(),
  effectDate: z.iso.date().optional(),
  foId: id.optional(),
  narration: z.string().trim().max(75).optional(),
  remarks: z.string().trim().max(250).optional(),
  items: z.array(z.object({
    memberId: id,
    accountId: id,
    amount: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0),
  })).min(1).max(200),
}).superRefine(({ items, transDate, effectDate }, ctx) => {
  if (new Set(items.map((item) => item.memberId)).size !== items.length ||
      new Set(items.map((item) => item.accountId)).size !== items.length) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "Each member and account may be used once per batch." });
  }
  if (transDate && effectDate && effectDate > transDate) {
    ctx.addIssue({ code: "custom", path: ["effectDate"], message: "Effective date must be on or before the transaction date." });
  }
});

export const groupCollectionMembersDto = z.object({
  group_id: apiId,
  members: z.array(z.object({
    serial_no: apiId,
    member_id: apiId,
    member_no: z.union([z.string(), z.number()]),
    member_name: z.string(),
    accounts: z.array(z.object({
      account_id: apiId,
      account_no: z.union([z.string(), z.number()]),
      available_balance: decimal,
    })),
  })),
});

export const groupCollectionBatchDto = z.object({
  batch_id: apiId,
  group_id: apiId,
  trans_type_cd: groupCollectionTypeSchema,
  items: z.array(z.object({
    member_id: apiId,
    account_id: apiId,
    trans_id: apiId,
    trans_no: z.string(),
    status_cd: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    amount: decimal,
    balance_after: decimal.nullable(),
    voucher_id: apiId.nullish(),
  })),
});
