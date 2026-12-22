import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildMemberBatchInput, freezeMemberBatch, invalidateMemberQuotes } from "../src/features/los/applications/utils/loan-member-batch";
import type { LoanMemberBatchDraftMember } from "../src/features/los/applications/utils/loan-member-batch";
import { loanMemberBatchSchema } from "../src/features/los/schemas/loan-member-batch.schema";
import { computeMonthlyEquivalent, getRepaymentFrequencyMeta } from "../src/features/los/applications/utils/loan-calculations";

const header = { request_id: "550e8400-e29b-41d4-a716-446655440001", group_id: 3, application_date: "2026-10-15", scheme_id: 5, branch_id: 1, fo_id: 2, appl_tenure: 30, repay_duration_cd: 2 };
const members: LoanMemberBatchDraftMember[] = [
  { customer_id: 10, requested_amount: 10000, purpose_id: 1, appl_tenure: 30, repay_duration_cd: 2, beneficiary_name: "A", bank_account_no: "00123", ifsc_code: "ABCD0123456" },
  { customer_id: 11, requested_amount: 20000, purpose_id: 2, appl_tenure: 40, repay_duration_cd: 2, sb_account_id: 90 },
];
describe("member batch request", () => {
  it("keeps independent terms and freezes the identical request for retry", () => {
    const input = buildMemberBatchInput(header, members);
    const frozen = freezeMemberBatch(input);
    members[0].requested_amount = 999;
    const restored = JSON.parse(frozen);
    assert.equal(restored.members[0].requested_amount, 10000);
    assert.equal(restored.members[0].bank_account_no, "00123");
    assert.equal(restored.members[1].sb_account_id, 90);
    assert.equal(restored.members[1].purpose_id, 2);
    assert.equal("member_terms_mode" in restored, false);
    assert.equal(restored.application_date, "15/10/2026");
    assert.equal(restored.request_id, header.request_id);
    members[0].requested_amount = 10000;
  });
  it("rejects duplicate members, invalid request IDs and masked accounts", () => {
    assert.throws(() => buildMemberBatchInput(header, [members[0], members[0]]));
    assert.throws(() => buildMemberBatchInput({ ...header, request_id: "bad" }, members));
    assert.throws(() => buildMemberBatchInput(header, [{ ...members[0], bank_account_no: "******1234" }]));
  });
  it("keeps the quoted fee payment inside the selected member and separate from loan proceeds", () => {
    const payment = { payment_mode_cd: 4 as const, sb_account_id: 15, expected_amount: "25.66" };
    const input = buildMemberBatchInput(header, [members[0], { ...members[1], application_charge_payment: payment }]);
    const parsed = loanMemberBatchSchema.parse(JSON.parse(freezeMemberBatch(input)));
    assert.equal(parsed.members[0].application_charge_payment, undefined);
    assert.equal(parsed.members[1].sb_account_id, 90);
    assert.deepEqual(parsed.members[1].application_charge_payment, payment);
    assert.equal(loanMemberBatchSchema.safeParse({ ...input, members: [
      { ...members[0], application_charge_payment: { payment_mode_cd: 4, expected_amount: "25.66" } },
    ] }).success, false);
  });
  it("enforces the documented legacy and member field boundaries", () => {
    const memberBatch = buildMemberBatchInput(header, members);
    assert.equal(loanMemberBatchSchema.safeParse(memberBatch).success, true);
    for (const key of ["payment_mode_cd", "bank_name", "prev_account_id", "prev_outs_amt", "beneficiary_name", "center_id"]) {
      assert.equal(loanMemberBatchSchema.safeParse({ ...memberBatch, [key]: 1 }).success, false, key);
    }
    for (const key of ["payment_mode_cd", "bank_name", "prev_account_id", "loan_purpose"]) {
      assert.equal(loanMemberBatchSchema.safeParse({ ...memberBatch, members: [{ ...memberBatch.members[0], [key]: 1 }] }).success, false, key);
    }
    assert.equal(loanMemberBatchSchema.safeParse({ ...memberBatch, member_terms_mode: "member" }).success, true);
    assert.equal(loanMemberBatchSchema.safeParse({ ...memberBatch, member_terms_mode: "legacy" }).success, false);
  });
  it("serializes repayment metadata and preserves the original recovery request", () => {
    const frozen = freezeMemberBatch(buildMemberBatchInput(header, members));
    const frequency = getRepaymentFrequencyMeta(2, "Weekly");
    const original = [{
      customerId: 10,
      requestedAmount: "10000",
      household: { income: "500" },
      quoteKey: "verified",
      quotation: { frequency },
    }];

    assert.deepEqual(JSON.parse(JSON.stringify(original[0].quotation)), { frequency });
    assert.equal(computeMonthlyEquivalent(69.08, frequency), 299.35);
    const restored = JSON.parse(JSON.stringify({ frozen, members: invalidateMemberQuotes(original) }));

    assert.equal(restored.frozen, frozen);
    assert.deepEqual(restored.members, [{ customerId: 10, requestedAmount: "10000", household: { income: "500" }, quotation: null }]);
    assert.equal(original[0].quoteKey, "verified");
  });
});
