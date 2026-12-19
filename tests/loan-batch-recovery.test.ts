import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { fetchLoanApplicationBatch } from "../src/features/los/services/los-client";
import { reconcileRecoveredBatch } from "../src/features/los/applications/utils/member-batch-workflow";
import type { LoanBatchRecovery } from "../src/features/los/schemas/loan-batch-recovery.schema";

const requestId = "e5125580-f956-40bc-90d2-3c890a8a1111";
const batch: LoanBatchRecovery = {
 batch_id: 77, request_id: requestId, payload_hash: "opaque", batch_date: "2026-10-28", group_id: 3, group_name: "Group", branch_id: 1, created_by: 1, created_at: "2026-10-28", application_count: 2, total_appl_amount: 300,
 recovery_status: "completed", applications: [
  { application_id: 202, application_no: "B", member_id: 11, member_name: "B", scheme_id: 5, scheme_name: "Loan", purpose_id: 1, appl_amount: 200, appl_tenure: 1, repay_duration_cd: 4, appl_status_cd: 1, appl_status: "Pending", loan_account_id: null, loan_account_no: null, disbursed_amount: null, ln_status_cd: null },
  { application_id: 201, application_no: "A", member_id: 10, member_name: "A", scheme_id: 5, scheme_name: "Loan", purpose_id: 1, appl_amount: 100, appl_tenure: 1, repay_duration_cd: 4, appl_status_cd: 1, appl_status: "Approved", loan_account_id: 90, loan_account_no: "L90", disbursed_amount: 0, ln_status_cd: 1 },
 ]
};
const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const read = async (id: number) => ({ application_id: id, cust_id_primary: id === 201 ? 10 : 11, batch_id: 77 });

test("workspace recovery client reads request and batch IDs through BFF and reconciles out of order", async () => {
 const urls: string[] = [];
 globalThis.fetch = (async (input, init) => { assert.equal(init?.method ?? "GET", "GET"); urls.push(String(input)); return response({ success: true, data: batch }); }) as typeof fetch;
 for (const lookup of [{request_id: requestId}, {batch_id: 77}, {request_id: requestId, batch_id: 77}]) {
  const result = await fetchLoanApplicationBatch(lookup);
  const mapping = await reconcileRecoveredBatch(result, lookup, read);
  assert.equal(mapping.get(10), 201); assert.equal(mapping.get(11), 202);
 }
 assert.equal(urls.length, 3); assert.ok(urls.every((url) => url.startsWith("/api/los/applications/batch?")));
});

test("recovery fails closed on missing, duplicated, wrong batch or borrower identity", async () => {
 await assert.rejects(reconcileRecoveredBatch({...batch, application_count: 3}, {batch_id:77}, read));
 await assert.rejects(reconcileRecoveredBatch({...batch, applications:[batch.applications[0], batch.applications[0]]}, {batch_id:77}, read));
 await assert.rejects(reconcileRecoveredBatch(batch, {batch_id:78}, read));
 await assert.rejects(reconcileRecoveredBatch(batch, {request_id:requestId}, async (id) => ({application_id:id, cust_id_primary:99, batch_id:77})));
 await assert.rejects(reconcileRecoveredBatch({...batch, recovery_status:"empty", applications:[], application_count:0}, {batch_id:77}, read));
});

test("403 and 404 recovery perform no replacement submission", async () => {
 for (const status of [403,404]) {
  const methods: string[] = [];
  globalThis.fetch = (async (_input, init) => { methods.push(init?.method ?? "GET"); return response({success:false, message:"Unavailable"}, status); }) as typeof fetch;
  await assert.rejects(fetchLoanApplicationBatch({request_id: requestId}));
  assert.deepEqual(methods, ["GET"]);
 }
});

test("sanction handoff verifies account and borrower while retaining unsanctioned members", async () => {
 const { buildSanctionHandoffSummary } = await import("../src/features/los/utils/sanction-handoff");
 const row = { loan_application_id: 201, application_no: "A", member_name: "A" };
 const result = { sanctioned_amount: 100, loan_account: { loan_account_id: 90, loan_account_no: "L90" } };
 const details = async (id: number) => ({ application_id: id, application_no: id === 201 ? "A" : "B", member_name: id === 201 ? "A" : "B", cust_id_primary: id === 201 ? 10 : 11, batch_id: 77, group_id: 3 });
 const accounts = async () => [{ applicationId: 201, custIdPrimary: 10, loanAccountId: 90, batchId: 77, sanction: {sanctionedAmount:100} }];
 const params = { row, approvalResult: result, sanctionedAmount: 100, fetchDetail: details, fetchAccountsByApp: accounts, fetchBatch: async () => batch } as unknown as Parameters<typeof buildSanctionHandoffSummary>[0];
 const summary = await buildSanctionHandoffSummary(params);
 assert.equal(summary.batchMembers.length, 2);
 assert.equal(summary.batchMembers.find((item) => item.memberId === 10)?.loanAccountId, 90);
 assert.equal(summary.batchMembers.find((item) => item.memberId === 11)?.loanAccountId, null);
 const wrong = await buildSanctionHandoffSummary({ ...params, fetchAccountsByApp: async () => [{ applicationId:201, custIdPrimary:11, loanAccountId:90, batchId:77 } as never] });
 assert.equal(wrong.batchMappingIncomplete, true);
 assert.equal(wrong.loanAccountId, null);
});
