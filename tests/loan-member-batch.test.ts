import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildMemberBatchInput, freezeMemberBatch, invalidateMemberQuotes } from "../src/features/los/applications/utils/loan-member-batch";
import type { LoanMemberBatchDraftMember } from "../src/features/los/applications/utils/loan-member-batch";
import { loanLegacyBatchSchema, loanMemberBatchSchema } from "../src/features/los/schemas/loan-member-batch.schema";

const header = { request_id: "550e8400-e29b-41d4-a716-446655440001", group_id: 3, application_date: "2026-10-15", scheme_id: 5, branch_id: 1, fo_id: 2, appl_tenure: 30, repay_duration_cd: 2 };
const members: LoanMemberBatchDraftMember[] = [
  { customer_id: 10, requested_amount: 10000, purpose_id: 1, appl_tenure: 30, repay_duration_cd: 2, payment_mode_cd: 3, beneficiary_name: "A", bank_account_no: "00123", ifsc_code: "ABCD0123456" },
  { customer_id: 11, requested_amount: 20000, purpose_id: 2, appl_tenure: 40, repay_duration_cd: 2, payment_mode_cd: 4, sb_account_id: 90 },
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
    assert.equal(restored.member_terms_mode, "member");
    assert.equal(restored.request_id, header.request_id);
    members[0].requested_amount = 10000;
  });
  it("rejects duplicate members, invalid request IDs and masked accounts", () => {
    assert.throws(() => buildMemberBatchInput(header, [members[0], members[0]]));
    assert.throws(() => buildMemberBatchInput({ ...header, request_id: "bad" }, members));
    assert.throws(() => buildMemberBatchInput(header, [{ ...members[0], bank_account_no: "******1234" }]));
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
    const legacy = { group_id: 3, scheme_id: 5, appl_tenure: 30, repay_duration_cd: 2, members: [{ customer_id: 10, requested_amount: 1000 }] };
    assert.equal(loanLegacyBatchSchema.safeParse(legacy).success, true);
    assert.equal(loanLegacyBatchSchema.safeParse({ ...legacy, beneficiary_name: "Member" }).success, true);
    assert.equal(loanLegacyBatchSchema.safeParse({ ...legacy, request_id: header.request_id }).success, false);
    assert.equal(loanLegacyBatchSchema.safeParse({ ...legacy, members: [{ ...legacy.members[0], beneficiary_name: "Member" }] }).success, false);
  });
  it("preserves member data when changed scheme terms invalidate quotes", () => {
    const original = [{ customerId: 4, requestedAmount: "1000", household: { income: "500" }, quoteKey: "old", quotation: { amount: 1000 } }];
    const next = invalidateMemberQuotes(original);
    assert.deepEqual(next, [{ customerId: 4, requestedAmount: "1000", household: { income: "500" }, quoteKey: undefined, quotation: null }]);
    assert.equal(original[0].quoteKey, "old");
  });
});
