import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { saveSettlement } from "@/features/deposits/fd-settlement/services/fd-settlement-client";
import { settlementSaveSchema } from "@/features/deposits/fd-settlement/schemas/fd-settlement.schema";
import { settlementQuoteDtoSchema } from "@/features/deposits/fd-settlement/schemas/fd-settlement.schema";
import { mapSettlementQuoteDto } from "@/features/deposits/fd-settlement/mappers/fd-settlement.mapper";
import { depositTimeline } from "@/features/deposits/fd-settlement/utils/deposit-timeline";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const request = { accountId: 1, submit: true, settlementType: "premature" as const, settlementDate: "2026-12-10", reason: "customer" as const, paymentMode: "cash" as const, quoteId: "quote-1", netPayable: 100 };

it("sends a settlement with its quote and without an optional document", async () => {
  globalThis.fetch = async (_url, options) => {
    const form = options?.body as FormData;
    assert.equal(form.has("document"), false);
    assert.deepEqual(JSON.parse(String(form.get("payload"))), request);
    return Response.json({ success: true, data: { id: 1 } });
  };
  await saveSettlement(request, null);
});

it("retains quote and conditional payment requirements for submission", () => {
  assert.equal(settlementSaveSchema.safeParse(request).success, true);
  assert.equal(settlementSaveSchema.safeParse({ ...request, quoteId: "" }).success, false);
  assert.equal(settlementSaveSchema.safeParse({ ...request, paymentMode: "cheque" }).success, false);
  assert.equal(settlementSaveSchema.safeParse({ ...request, paymentMode: "neft", beneficiaryAccount: "1" }).success, false);
  assert.equal(settlementSaveSchema.safeParse({ ...request, settlementType: "renewal", paymentMode: undefined }).success, true);
});

it("positions milestones using calendar days and clamps before opening and after maturity", () => {
  assert.deepEqual(depositTimeline("2024-02-28", "2024-03-03", "2024-03-01", "2024-02-29"), { total: 4, elapsed: 2, remaining: 2, progress: 50, lock: 25, matured: false });
  assert.equal(depositTimeline("2024-02-28", "2024-03-03", "2024-02-27", "")?.progress, 0);
  assert.equal(depositTimeline("2024-02-28", "2024-03-03", "2024-03-04", "2024-03-03")?.progress, 100);
  assert.equal(depositTimeline("2024-02-28", "2024-02-28", "2024-02-28", ""), null);
  assert.equal(depositTimeline("2024-02-30", "2024-03-03", "2024-03-01", ""), null);
});

it("maps string penalty context and preserves the server financial amounts", () => {
  const dto = settlementQuoteDtoSchema.parse({ settlement_date: "10/12/2026", quote_id: "q", principal_amount: 200, interest_amount: 0.06, overdue_interest: 0, penalty_amount: 4, interest_recovery: 0, tds_amount: 0, other_deductions: 0, net_payable: 196.06, charge_context: { interest_method: "2", base_rate: "5.50", penalty_rate: "2", penalty_base_amount: "200.06", penalty_basis: "principal_plus_interest_due", opening_slab_id: "5" } });
  const quote = mapSettlementQuoteDto(dto);
  assert.equal(quote?.netPayable, 196.06);
  assert.equal(quote?.penalty, 4);
  assert.equal(quote?.chargeContext?.interestMethod, 2);
  assert.equal(quote?.chargeContext?.baseRate, 5.5);
  assert.equal(quote?.chargeContext?.penaltyBaseAmount, 200.06);
  assert.equal(quote?.chargeContext?.penaltyBasis, "principal_plus_interest_due");
});
