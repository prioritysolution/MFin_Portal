import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loanQuoteRequestSchema, loanQuoteResponseSchema } from "../src/features/los/schemas/loan-quote.schema";
import { convertApiDates } from "../src/lib/api/api-dates";
import { readFileSync } from "node:fs";

const request = { scheme_id: 1, application_date: "2026-10-15", appl_amount: 10000, appl_tenure: 30, repay_duration_cd: 2, purpose_id: 2, member_id: 5 };
describe("loan quote request contract", () => {
  it("accepts the seven fields and rejects extra fields", () => {
    assert.equal(loanQuoteRequestSchema.safeParse(request).success, true);
    assert.equal(loanQuoteRequestSchema.safeParse({ ...request, application_id: 5 }).success, false);
    assert.equal(loanQuoteRequestSchema.safeParse({ ...request, payment_mode_cd: 1 }).success, false);
  });
  it("uses ISO in the browser and converts once for the public API", () => {
    assert.deepEqual(convertApiDates(request, "out"), { ...request, application_date: "15/10/2026" });
    assert.equal(loanQuoteRequestSchema.safeParse({ ...request, application_date: "15/10/2026" }).success, false);
  });
  it("rejects incomplete or malformed response data", () => {
    assert.equal(loanQuoteResponseSchema.safeParse({ principal_amount: 10000 }).success, false);
  });
  it("routes quotes to the quotation service rather than application creation", () => {
    const source = readFileSync("src/app/api/los/applications/quote/route.ts", "utf8");
    assert.match(source, /quoteLoanApplication\(parsed\.data, request\.signal\)/);
    assert.doesNotMatch(source, /createLoanApplication|LoanApplicationAdd|bulk_create/);
  });
});
