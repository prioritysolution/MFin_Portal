import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateLoanQuote, verifyQuoteUnchanged } from "../src/features/los/applications/utils/quote-validation";
import type { LoanApplicationQuote, LoanApplicationQuoteInput } from "../src/features/los/types/los.types";

const input: LoanApplicationQuoteInput = { scheme_id: 1, application_date: "2026-10-15", appl_amount: 100, appl_tenure: 3, repay_duration_cd: 4, purpose_id: 2, member_id: 5 };
const rows = [33.33, 33.33, 33.34].map((principal, i) => ({ installment_no: i + 1, due_date: `2026-0${i + 1}-01`, opening_principal: [100, 66.67, 33.34][i], principal_due: principal, interest_due: 1, total_due: principal + 1, closing_principal: [66.67, 33.34, 0][i] }));
const quote: LoanApplicationQuote = { scheme_id: 1, slab_id: 9, slab_max_duration: 3, repay_schedule_cd: 3, repay_schedule: "Monthly", repay_duration_cd: 4, intt_type: "Flat", interest_rate: 1, principal_amount: 100, tenure: 3, installment_amount: 34.33, final_installment_amount: 34.34, total_interest: 3, total_repayable: 103, application_charges_total: 0, sanction_charges_total: 0, disbursement_charges_total: 0, total_charges: 0, net_disbursal_amount: 100, apr_percent: null, savings_balance: null, required_savings: null, fees: [], schedule_preview: rows };
describe("server quote reconciliation", () => {
  it("requotes before saving and detects changed terms", async () => {
    let calls = 0;
    const unchanged = await verifyQuoteUnchanged(input, quote, async (actual) => { calls++; assert.deepEqual(actual, input); return { ...quote }; });
    assert.equal(unchanged, true); assert.equal(calls, 1);
    assert.equal(await verifyQuoteUnchanged(input, quote, async () => ({ ...quote, interest_rate: 2 })), false);
  });
  it("accepts a rounded complete monthly schedule and identifies partial previews", () => {
    assert.deepEqual(validateLoanQuote(quote, input, 9, 3), { error: null, scheduleComplete: false });
    assert.deepEqual(validateLoanQuote({ ...quote, schedule_preview: rows.slice(0, 1) }, input, 9, 3), { error: null, scheduleComplete: false });
  });
  it("requires the server completeness assertion and reconciles its counts", () => {
    const complete = { ...quote, schedule_complete: true, schedule_installment_count: 3, schedule_expected_count: 3 };
    assert.deepEqual(validateLoanQuote(complete, input, 9, 3), { error: null, scheduleComplete: true });
    assert.equal(validateLoanQuote({ ...complete, schedule_complete: false }, input, 9, 3).error, "scheduleMismatch");
    assert.equal(validateLoanQuote({ ...complete, schedule_preview: rows.slice(0, 1), schedule_installment_count: 1 }, input, 9, 3).error, "scheduleMismatch");
    assert.equal(validateLoanQuote({ ...complete, schedule_preview: rows.slice(0, 1), schedule_installment_count: 1, schedule_complete: false }, input, 9, 3).scheduleComplete, false);
    assert.equal(validateLoanQuote({ ...complete, schedule_installment_count: 2 }, input, 9, 3).error, "scheduleMismatch");
    assert.equal(validateLoanQuote({ ...complete, total_interest: 4 }, input, 9, 3).error, "scheduleMismatch");
  });
  it("rejects inconsistent principal, interest, repayment, final installment, and schedule type", () => {
    for (const changed of [{ principal_amount: 101 }, { total_interest: 4 }, { total_repayable: 104 }, { final_installment_amount: 35 }, { repay_schedule_cd: 3 }]) {
      const q = { ...quote, ...changed };
      assert.ok(validateLoanQuote(q, input, 9, changed.repay_schedule_cd === 3 ? 4 : 3).error);
    }
  });
  it("accepts balloon schedule 4 with duration 4 and rejects monthly substitution", () => {
    const balloon = { ...quote, repay_schedule_cd: 4, repay_schedule: "Balloon", final_installment_amount: 103, schedule_preview: [{ ...rows[0], closing_principal: 0, principal_due: 100, interest_due: 3, total_due: 103 }] };
    assert.equal(validateLoanQuote(balloon, input, 9, 4).error, null);
    assert.equal(validateLoanQuote(quote, input, 9, 4).error, "termsMismatch");
  });
  it("reconciles tax-inclusive fees by application, sanction and disbursement stage", () => {
    const fees = [1, 2, 3, 4, 5].map((stage) => ({ charge_id: stage, charge_name: "Fee", deduct_during_cd: stage, charge_amount: 1, tax_amount: 0.1, total_charge: 1.1 }));
    const priced = { ...quote, fees, application_charges_total: 1.1, sanction_charges_total: 2.2, disbursement_charges_total: 2.2, total_charges: 5.5, upfront_payment_total: 3.3, apr_net_amount: 94.5, net_disbursal_amount: 97.8 };
    assert.equal(validateLoanQuote(priced, input, 9, 3).error, null);
    assert.equal(validateLoanQuote({ ...priced, sanction_charges_total: 0 }, input, 9, 3).error, "feeMismatch");
    assert.equal(validateLoanQuote({ ...priced, net_disbursal_amount: 100 }, input, 9, 3).error, "feeMismatch");
    assert.equal(validateLoanQuote({ ...priced, net_disbursal_amount: 94.5 }, input, 9, 3).error, "feeMismatch");
    assert.equal(validateLoanQuote({ ...priced, fees: [{ ...fees[0], deduct_during_cd: 8 }] }, input, 9, 3).error, "unknownChargeStage");
    assert.equal(validateLoanQuote({ ...priced, fees: [{ ...fees[0], tax_amount: 0.2 }, ...fees.slice(1)] }, input, 9, 3).error, "feeMismatch");
  });
});
