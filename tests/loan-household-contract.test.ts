import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { emptyHouseholdFields, householdEditChanges, householdFieldsFromRecord, householdReadbackMatches, parseHouseholdFields } from "../src/features/los/applications/utils/loan-household";
import { loanHouseholdSchema } from "../src/features/los/schemas/loan-household.schema";
import { loanMemberBatchSchema } from "../src/features/los/schemas/loan-member-batch.schema";
import { buildMemberBatchInput, freezeMemberBatch } from "../src/features/los/applications/utils/loan-member-batch";
import { buildIndividualAddPayload, buildIndividualEditPayload } from "../src/features/los/applications/utils/loan-application-payload";
import { emptyDisbursementDraft } from "../src/features/los/applications/schemas/loan-application.schema";
import { submitLoanApplication, submitLoanMemberBatch, updateLoanApplication } from "../src/features/los/services/los-client";
import type { LoanHouseholdRecord } from "../src/features/los/schemas/loan-household.schema";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
const record: LoanHouseholdRecord = { id: 5, loan_application_id: 42, family_member: 4, earning_member: 2, monthly_income: 20000, agri_income: 5000, business_income: 3000, other_income: 0, monthly_expenses: 12000, existing_loan_emi: 1500, proposed_loan_emi: 1200, total_monthly_income: 28000 };

test("household accepts exactly documented fields and validates numbers and composition", () => {
 const fields = { ...emptyHouseholdFields(), family_member: "4", earning_member: "2", monthly_income: "20000", agri_income: "5000", other_income: "0" };
 assert.deepEqual(parseHouseholdFields(fields), { family_member: 4, earning_member: 2, monthly_income: 20000, agri_income: 5000, other_income: 0 });
 assert.throws(() => parseHouseholdFields(emptyHouseholdFields()));
 assert.throws(() => parseHouseholdFields({ ...fields, earning_member: "5" }));
 assert.throws(() => parseHouseholdFields({ ...fields, monthly_income: "2.001" }));
 assert.throws(() => parseHouseholdFields({ ...fields, monthly_income: "1000000" }));
 assert.equal(loanHouseholdSchema.safeParse({ monthly_income: 1, food_expense: 2 }).success, false);
});

test("edit preserves unchanged fields, sends a partial update and verifies real application identity", () => {
 const fields = householdFieldsFromRecord(record);
 assert.equal(householdEditChanges(fields, fields), undefined);
 assert.deepEqual(householdEditChanges({ ...fields, agri_income: "6000" }, fields), { agri_income: 6000 });
 assert.deepEqual(householdEditChanges({ ...fields, agri_income: "" }, fields), { agri_income: null, family_member: 4 });
 assert.equal(householdReadbackMatches(42, { agri_income: 5000 }, record), true);
 assert.equal(householdReadbackMatches(43, { agri_income: 5000 }, record), false);
 assert.equal(householdReadbackMatches(42, null, null), true);
 assert.equal(householdReadbackMatches(42, null, undefined), false);
});

test("individual create and edit send exact household through the browser BFF", async () => {
 const requests: Record<string, unknown>[] = [];
 globalThis.fetch = (async (_url, init) => { requests.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({success:true,data:{application_id:42}}), {status:200,headers:{"content-type":"application/json"}}); }) as typeof fetch;
 const base = { applicationDate:"2026-12-18", custTypeCd:2, custIdPrimary:7, custIdJoint1:null, custIdJoint2:null, schemeId:3, purposeId:null, applAmount:1000, applTenure:10, repayDurationCd:2, foId:1, branchId:1, remarks:"", disbursement:emptyDisbursementDraft() };
 await submitLoanApplication(buildIndividualAddPayload({ ...base, household:{ monthly_income:20000, agri_income:5000 } }));
 const edit = { applicationId:42, applAmount:1000, applTenure:10, repayDurationCd:2, purposeId:null, foId:1, custIdJoint1:null, custIdJoint2:null, remarks:"", disbursement:emptyDisbursementDraft() };
 await updateLoanApplication(buildIndividualEditPayload({ ...edit, household: { monthly_expenses:12000 } }));
 await updateLoanApplication(buildIndividualEditPayload({ ...edit, household: null }));
 await updateLoanApplication(buildIndividualEditPayload(edit));
 assert.deepEqual(requests[0].household, { monthly_income:20000, agri_income:5000 });
 assert.deepEqual(requests[1].household, { monthly_expenses:12000 });
 assert.equal(requests[2].household, null); assert.equal("household" in requests[3], false);
});

test("member batch keeps each household independent and the frozen retry payload stable", async () => {
 const header = { request_id:"e5125580-f956-40bc-90d2-3c890a8a1111", group_id:1, scheme_id:3, branch_id:1, fo_id:1, application_date:"2026-12-18", appl_tenure:10, repay_duration_cd:2 };
 const input = buildMemberBatchInput(header, [ {customer_id:7,requested_amount:1000,purpose_id:1,appl_tenure:10,repay_duration_cd:2,payment_mode_cd:1,household:{monthly_income:2000}}, {customer_id:8,requested_amount:2000,purpose_id:1,appl_tenure:10,repay_duration_cd:2,payment_mode_cd:1,household:{monthly_income:4000}} ]);
 assert.equal(loanMemberBatchSchema.safeParse(input).success, true);
 assert.equal(loanMemberBatchSchema.safeParse({ ...input, household: { monthly_income:1 } }).success, false);
 const frozen = freezeMemberBatch(input); const sent: unknown[] = [];
 globalThis.fetch = (async (_url, init) => { sent.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ success:true, data:{status:201,batch:{batch_id:1,request_id:header.request_id,replayed:false,applications:[]}} }), {status:201,headers:{"content-type":"application/json"}}); }) as typeof fetch;
 await submitLoanMemberBatch(JSON.parse(frozen));
 const body = sent[0] as { members: Array<{ household: { monthly_income: number } }> };
 assert.equal(body.members[0].household.monthly_income, 2000); assert.equal(body.members[1].household.monthly_income, 4000); assert.equal(freezeMemberBatch(input), frozen);
});
