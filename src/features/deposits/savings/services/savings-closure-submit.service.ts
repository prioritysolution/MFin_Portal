import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";

export const savingsClosureSubmitSchema = z.object({
  account_id: z.number().int().positive(),
  closing_date: z.iso.date(),
  closing_reason: z.string().trim().min(1).max(150),
  interest_amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/).optional(),
  pay_mode_cd: z.union([z.literal(1), z.literal(4)]).optional(),
  sb_account_id: z.number().int().positive().optional(),
}).superRefine((value, ctx) => {
  if ((value.pay_mode_cd === 4) !== (value.sb_account_id != null) || value.sb_account_id === value.account_id) {
    ctx.addIssue({ code: "custom", message: "Invalid destination account", path: ["sb_account_id"] });
  }
});

const decimal = z.union([z.string().regex(/^\d+(?:\.\d+)?$/), z.number().finite().nonnegative()]).transform(String);
const resultSchema = z.object({
  closure_request_id: z.coerce.number().int().positive(), account_id: z.coerce.number().int().positive(),
  status_cd: z.union([z.literal(2), z.literal(5)]), principal_amount: decimal,
  calculated_interest: decimal, interest_amount: decimal, payout_amount: decimal,
  voucher_no: z.string().nullish(),
});

export async function submitSavingsClosure(input: z.infer<typeof savingsClosureSubmitSchema>, signal: AbortSignal) {
  const { token } = await requireAuthSession();
  const raw = await api.post<unknown>(endpoints.depositAccount.savingsClosureSubmit, input, { accessToken: token, expectEnvelope: true, signal });
  const parsed = resultSchema.safeParse(raw);
  if (!parsed.success || parsed.data.account_id !== input.account_id) {
    throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Closure response could not be verified. Check the account and approval queue before retrying." });
  }
  return parsed.data;
}
