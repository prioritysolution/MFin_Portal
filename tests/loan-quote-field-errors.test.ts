import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { currentQuoteState, mapQuoteErrors } from "../src/features/los/applications/utils/quote-errors";

describe("loan quote field errors", () => {
  it("maps all documented fields and retains multiple and unknown errors", () => {
    const result = mapQuoteErrors({ status: 422, details: { formErrors: ["General"], fieldErrors: {
      scheme_id: ["Scheme"], member_id: ["Member"], purpose_id: ["Purpose"], application_date: ["Date"],
      appl_amount: ["Amount", "Gap"], appl_tenure: ["Tenure"], repay_duration_cd: ["Frequency"], unknown: ["Other"],
    } } });
    assert.deepEqual(result.fields, { schemeId: "Scheme", primaryMember: "Member", purposeId: "Purpose", applicationDate: "Date", requestedAmount: "Amount Gap", tenure: "Tenure", repayDuration: "Frequency" });
    assert.deepEqual(result.general, ["General", "Other"]);
  });
  it("accepts the BFF request-validation shape and isolates independent member results", () => {
    const first = mapQuoteErrors({ status: 422, details: { appl_amount: ["First"] } });
    const second = mapQuoteErrors({ status: 422, details: { member_id: ["Second"] } });
    assert.deepEqual(first.fields, { requestedAmount: "First" });
    assert.deepEqual(second.fields, { primaryMember: "Second" });
    assert.deepEqual(mapQuoteErrors(null), { fields: {}, general: [] });
  });
  it("ignores field-like details on non-validation errors", () => {
    assert.deepEqual(mapQuoteErrors({ status: 500, details: { appl_amount: ["Invalid"] } }), { fields: {}, general: [] });
  });
  it("clears field errors for changed terms, another member, retry or success", () => {
    const failed = { key: "member-1-amount-10", attempt: 0, errors: mapQuoteErrors({ status: 422, details: { appl_amount: ["Invalid"] } }) };
    assert.equal(currentQuoteState(failed, "member-1-amount-11", 0), null);
    assert.equal(currentQuoteState(failed, "member-2-amount-10", 0), null);
    assert.equal(currentQuoteState(failed, failed.key, 1), null);
    assert.deepEqual(currentQuoteState({ key: failed.key, attempt: 0, errors: mapQuoteErrors(null) }, failed.key, 0)?.errors.fields, {});
  });
});
