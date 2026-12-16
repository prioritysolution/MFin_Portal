import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import type { SavingsClosureQuote } from "../types/savings-closure-quote.types";

const decimal = z.union([z.string().regex(/^-?\d+(?:\.\d+)?$/), z.number().finite()]).transform(String);
const flag = z.union([z.boolean(), z.literal(0), z.literal(1), z.literal("0"), z.literal("1")]).transform((value) => value === true || value === 1 || value === "1");
const responseSchema = z.object({ success: z.literal(true), data: z.object({
  account_id: z.coerce.number().int().positive(), closing_date: z.iso.date(), current_balance: decimal,
  interest_allowed: flag, rate: decimal, last_interest_date: z.string().nullish(), interest_from_date: z.string().nullish(),
  interest_days: z.coerce.number().int().nonnegative(), balance_days: decimal, calculated_interest: decimal,
}) });

export async function getSavingsClosureQuote(accountId: number, closingDate: string | undefined, signal: AbortSignal): Promise<SavingsClosureQuote> {
  const { token } = await requireAuthSession();
  const response = await api.get<unknown>(endpoints.depositAccount.savingsClosureQuote, {
    accessToken: token, expectEnvelope: false, signal, searchParams: { account_id: accountId, closing_date: closingDate },
  });
  const parsed = responseSchema.safeParse(response);
  if (!parsed.success || parsed.data.data.account_id !== accountId) {
    throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected closure interest quote response" });
  }
  const row = parsed.data.data;
  return { accountId: row.account_id, closingDate: row.closing_date, currentBalance: row.current_balance,
    interestAllowed: row.interest_allowed, rate: row.rate, lastInterestDate: row.last_interest_date ?? null,
    interestFromDate: row.interest_from_date ?? null, interestDays: row.interest_days, balanceDays: row.balance_days,
    calculatedInterest: row.calculated_interest };
}
