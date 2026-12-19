import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMemberBatchInput, freezeMemberBatch } from "../src/features/los/applications/utils/loan-member-batch";
import { executeMemberBatch, indexedBatchErrors, createBatchRequestId, memberQuoteTerms } from "../src/features/los/applications/utils/member-batch-workflow";
import type { GroupMemberDraft } from "../src/features/los/applications/schemas/loan-application.schema";
import type { LoanSchemeSetup } from "../src/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "../src/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { LoanMemberBatchInput, LoanMemberBatchResult } from "../src/features/los/types/los.types";

const request = buildMemberBatchInput({ request_id: "550e8400-e29b-41d4-a716-446655440001", group_id: 3, application_date: "2026-10-15", scheme_id: 5, branch_id: 1, fo_id: 2, appl_tenure: 30, repay_duration_cd: 2 }, [
  { customer_id: 10, requested_amount: 10000, purpose_id: 1, appl_tenure: 30, repay_duration_cd: 2, payment_mode_cd: 3, beneficiary_name: "Member A", bank_account_no: "000000001234", ifsc_code: "ABCD0123456" },
  { customer_id: 11, requested_amount: 20000, purpose_id: 2, appl_tenure: 40, repay_duration_cd: 2, payment_mode_cd: 4, sb_account_id: 90 },
]);
const batch: LoanMemberBatchResult = { batch_id: 7, request_id: request.request_id, replayed: false, applications: [{ application_id: 102 }, { application_id: 101 }] };
const read = async (id: number) => ({ application_id: id, batch_id: 7, cust_id_primary: id === 101 ? 10 : 11 });
const frozen = freezeMemberBatch(request);

describe("member batch orchestration used by the workspace", () => {
  it("submits independent terms, reconciles out of order, and yields correct child application IDs", async () => {
    let receipt: LoanMemberBatchResult | null = null;
    const outcome = await executeMemberBatch({ frozen, result: null }, async (input) => {
      assert.deepEqual(input, JSON.parse(frozen));
      assert.equal("payment_mode_cd" in input.members[0], false);
      assert.equal(input.members[0].bank_account_no, "000000001234");
      assert.equal(input.members[1].sb_account_id, 90);
      return { status: 201, batch };
    }, read, (result) => { receipt = result; });
    assert.deepEqual(receipt, batch);
    assert.equal(outcome.mapping.get(10), 101);
    assert.equal(outcome.mapping.get(11), 102);
  });
  it("retains identical UUID and request after timeout; accepts 200 replay", async () => {
    const attempts: LoanMemberBatchInput[] = [];
    const submit = async (input: LoanMemberBatchInput) => {
      attempts.push(input);
      if (attempts.length === 1) throw new Error("timeout");
      return { status: 200, batch: { ...batch, replayed: true } };
    };
    await assert.rejects(executeMemberBatch({ frozen, result: null }, submit, read, () => assert.fail("unexpected receipt")));
    const outcome = await executeMemberBatch({ frozen, result: null }, submit, read, () => undefined);
    assert.deepEqual(attempts[0], attempts[1]);
    assert.equal(outcome.result.replayed, true);
  });
  it("retains receipt if read-back fails; reconciliation retries do not submit again", async () => {
    let receipt: LoanMemberBatchResult | null = null;
    await assert.rejects(executeMemberBatch({ frozen, result: null }, async () => ({ status: 201, batch }), async () => { throw new Error("read failed"); }, (result) => { receipt = result; }));
    assert.deepEqual(receipt, batch);
    const outcome = await executeMemberBatch({ frozen, result: receipt }, async () => { throw new Error("must not submit"); }, read, () => assert.fail("unexpected receipt"));
    assert.equal(outcome.mapping.get(11), 102);
  });
  it("propagates conflict and atomic 422 errors without read-back", async () => {
    for (const status of [409, 422]) {
      await assert.rejects(executeMemberBatch({ frozen, result: null }, async () => { throw Object.assign(new Error("request failed"), { status }); }, async () => { throw new Error("must not read"); }, () => assert.fail("unexpected receipt")), (error: unknown) => (error as {status: number}).status === status);
    }
    assert.deepEqual(indexedBatchErrors({ fieldErrors: { "members.1.payment_mode_cd": ["Invalid destination"], "members.0.appl_tenure": ["Invalid tenure"], "members.5.appl_tenure": ["Unknown"] } }, request.members), { 10: ["Invalid tenure"], 11: ["Invalid destination"] });
  });
  it("does not produce a mapping on duplicate identity or wrong batch", async () => {
    await assert.rejects(executeMemberBatch({ frozen, result: batch }, async () => { throw new Error("must not submit"); }, async (id) => ({ application_id: id, batch_id: 7, cust_id_primary: 10 }), () => undefined));
    await assert.rejects(executeMemberBatch({ frozen, result: batch }, async () => { throw new Error("must not submit"); }, async (id) => ({ application_id: id, batch_id: 8, cust_id_primary: 10 }), () => undefined));
  });
  it("uses member-specific slab, duration and purpose when matching server quote keys", () => {
    const scheme = { id: 5, repayScheduleCd: 2, defaultRepayDurationCd: 2 } as LoanSchemeSetup;
    const slabs: LoanSchemeSlab[] = [
      { id: 1, schemeId: 5, minAmount: 1000, maxAmount: 10000, roi: 12, maxDuration: 30, isActive: true, schemeIsActive: true, effectFrom: "2026-01-01", repayScheduleCd: 2 },
      { id: 2, schemeId: 5, minAmount: 10001, maxAmount: 25000, roi: 12.5, maxDuration: 40, isActive: true, schemeIsActive: true, effectFrom: "2026-01-01", repayScheduleCd: 2 },
    ] as LoanSchemeSlab[];
    const first = { customerId: 10, requestedAmount: "10000", tenure: 30, purposeId: 1 } as GroupMemberDraft;
    const second = { customerId: 11, requestedAmount: "20000", tenure: 40, purposeId: 2 } as GroupMemberDraft;
    const args = [scheme, slabs, "2026-10-15", "1:3", 15, 9, true] as const;
    const terms1 = memberQuoteTerms(first, ...args);
    const terms2 = memberQuoteTerms(second, ...args);
    assert.equal(terms1.resolution.slab?.id, 1);
    assert.equal(terms2.resolution.slab?.id, 2);
    assert.equal(terms2.tenure, 40);
    assert.equal(terms2.purpose, 2);
    assert.equal(terms2.duration, 2);
    const quotation = { source: "authoritative" } as NonNullable<GroupMemberDraft["quotation"]>;
    const key = JSON.stringify([{ scheme_id: 5, application_date: "2026-10-15", appl_amount: 20000, appl_tenure: 40, repay_duration_cd: 2, purpose_id: 2, member_id: 11 }, 2, 2, "1:3"]);
    assert.equal(memberQuoteTerms({ ...second, quoteKey: key, quotation }, ...args).quotation, quotation);
    assert.equal(memberQuoteTerms({ ...second, tenure: 39, quoteKey: key, quotation }, ...args).quotation, null);
    assert.equal(memberQuoteTerms({ ...first, quoteKey: key, quotation }, ...args).quotation, null);
  });
  it("generates distinct version-4 UUIDs", () => {
    const a = createBatchRequestId(), b = createBatchRequestId();
    assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.notEqual(a, b);
  });
  it("checks source wiring (not a rendered component test)", () => {
    const workspace = readFileSync("src/features/los/applications/components/LoanApplicationWorkspace.tsx", "utf8");
    assert.match(workspace, /executeMemberBatch\(attempt, submitLoanMemberBatch/);
    assert.match(workspace, /await persistMemberBatch\(attempt\)/);
    assert.match(workspace, /batchMapping\?\.get\(selectedBatchMember\)/);
    assert.match(workspace, /<LoanBatchChildren key=\{chosenApp\} applicationId=\{chosenApp\}/);
    assert.match(workspace, /await submitLoanApplicationBulk\(/);
    const child = readFileSync("src/features/los/applications/components/LoanBatchChildren.tsx", "utf8");
    assert.match(child, /saveCharge\(\{ \.\.\.input, application_id: applicationId \}/);
    assert.match(child, /saveGuarantor\(\{ \.\.\.input, application_id: applicationId \}/);
    assert.match(child, /saveMortgage\(\{ \.\.\.input, application_id: applicationId \}/);
    assert.match(child, /\{ application_id: applicationId \}\), project_name:/);
  });
});
