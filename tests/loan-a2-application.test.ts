import assert from "node:assert/strict";
import { test, afterEach } from "node:test";
import { loanMemberBatchSchema } from "../src/features/los/schemas/loan-member-batch.schema";
import { buildMemberBatchInput } from "../src/features/los/applications/utils/loan-member-batch";
import { buildIndividualAddPayload, buildIndividualEditPayload } from "../src/features/los/applications/utils/loan-application-payload";
import { emptyDisbursementDraft } from "../src/features/los/applications/schemas/loan-application.schema";
import { submitLoanMemberBatch, updateLoanApplication } from "../src/features/los/services/los-client";
import { depositAccountDtoSchema } from "../src/features/deposits/savings/schemas/deposit-account.schema";
import { mapDepositAccountDto } from "../src/features/deposits/savings/mappers/deposit-account.mapper";
import type { DepositAccountDto } from "../src/features/deposits/savings/types/deposit-account.types";
import { isEligibleBorrowerSavingsAccount } from "../src/features/lms/disbursement/utils/disbursement-reconciliation";
import { emptyProjectDraft, projectFundingExceedsCost } from "../src/features/los/applications/components/LoanProjectsSection";

const header = {request_id:"550e8400-e29b-41d4-a716-446655440001",group_id:3,scheme_id:5,appl_tenure:12,repay_duration_cd:4,branch_id:1,fo_id:2,application_date:"2026-10-15"};
const members = [{customer_id:10,requested_amount:1000,purpose_id:1,appl_tenure:12,repay_duration_cd:4,payment_mode_cd:1 as const},{customer_id:11,requested_amount:2000,purpose_id:2,appl_tenure:12,repay_duration_cd:4,payment_mode_cd:3 as const,beneficiary_name:"Member",bank_account_no:"00001234",ifsc_code:"ABCD0123456"}];
const original = globalThis.fetch; afterEach(() => {globalThis.fetch = original;});

test("actual member batch client emits only the A1 fields", async () => {
 const payload = buildMemberBatchInput(header,members);
 let posted: Record<string, unknown> | null = null;
 globalThis.fetch = (async (_url,init) => {posted=JSON.parse(String(init?.body)); return new Response(JSON.stringify({success:true,data:{status:201,batch:{batch_id:5,request_id:header.request_id,replayed:false,applications:[]}}}),{status:201,headers:{"content-type":"application/json"}});}) as typeof fetch;
 await submitLoanMemberBatch(payload);
 assert.equal(loanMemberBatchSchema.safeParse(payload).success,true);
 const rows = (posted as unknown as {members:Record<string,unknown>[]}).members;
 for(const row of rows) for(const field of ["loan_purpose","monthly_income","monthly_expense","existing_loan_obligation","household","tenure_unit_cd","slab_id","interest_rate","installment_amount","total_interest","total_repayment","pay_mode_cd","adjustment_ref"]) assert.equal(Object.hasOwn(row,field),false,field);
 assert.equal(rows[1].bank_account_no,"00001234"); assert.equal(rows[1].purpose_id,2);
 assert.equal(loanMemberBatchSchema.safeParse({...payload,members:[{...payload.members[0],loan_purpose:null}]}).success,false);
});

test("existing member edit posts only to edit action with original application and never primary or batch id", async () => {
 let posted:Record<string,unknown> | null = null;
 globalThis.fetch = (async (_url, init) => {posted=JSON.parse(String(init?.body));return new Response(JSON.stringify({success:true,data:{application_id:101}}),{headers:{"content-type":"application/json"}});}) as typeof fetch;
 const payload = buildIndividualEditPayload({applicationId:101,applAmount:1000,applTenure:12,repayDurationCd:4,purposeId:1,foId:2,custIdJoint1:null,custIdJoint2:null,remarks:"",disbursement:{...emptyDisbursementDraft(),paymentModeCd:"1"}});
 await updateLoanApplication(payload); const result=posted as unknown as Record<string,unknown>;
 assert.equal(result.action,"edit");assert.equal(result.application_id,101);assert.equal(Object.hasOwn(result,"cust_id_primary"),false);assert.equal(Object.hasOwn(result,"batch_id"),false);assert.equal(Object.hasOwn(result,"members"),false);
});

test("member edit omits unsupported previous account and only sends a documented outstanding amount", async () => {
 const base={applicationId:101,applAmount:1000,applTenure:12,repayDurationCd:4,purposeId:1,foId:2,custIdJoint1:null,custIdJoint2:null,remarks:"New note",disbursement:{...emptyDisbursementDraft(),paymentModeCd:"1"}};
 const unchanged=buildIndividualEditPayload({...base,previousAccountId:44,previousOutstanding:20});
 assert.equal("prev_account_id" in unchanged,false); assert.equal("remarks" in unchanged,false);
 const clear=buildIndividualEditPayload({...base,previousAccountId:null,previousOutstanding:null,previousChanged:true,remarksChanged:true});
 assert.equal("prev_account_id" in clear,false); assert.equal(clear.prev_outs_amt,null); assert.equal(clear.remarks,"New note");
 const changed=buildIndividualEditPayload({...base,previousAccountId:44,previousOutstanding:20,previousChanged:true});
 assert.equal("prev_account_id" in changed,false); assert.equal(changed.prev_outs_amt,20);
});

test("individual application sends stored destination fields without prohibited payment fields", () => {
 const disbursement={...emptyDisbursementDraft(),paymentModeCd:"3",beneficiaryName:"Member",bankName:"Bank",bankAccountNo:"00001234",ifscCode:"ABCD0123456"};
 const payload=buildIndividualAddPayload({applicationDate:"2026-12-19",custTypeCd:2,custIdPrimary:1,custIdJoint1:null,custIdJoint2:null,schemeId:2,purposeId:null,applAmount:1000,applTenure:30,repayDurationCd:2,foId:null,branchId:1,remarks:"",previousAccountId:44,previousOutstanding:20,disbursement});
 for (const key of ["payment_mode_cd","bank_name","prev_account_id","pay_mode_cd","adjustment_ref"]) assert.equal(Object.hasOwn(payload,key),false,key);
 assert.equal(payload.bank_account_no,"00001234"); assert.equal(payload.prev_outs_amt,20);
 const masked=buildIndividualEditPayload({applicationId:4,applAmount:1000,applTenure:30,repayDurationCd:2,purposeId:null,foId:null,custIdJoint1:null,custIdJoint2:null,remarks:"",disbursement:{...disbursement,bankAccountNo:"******1234"}});
 assert.equal(masked.bank_account_no,undefined);
});

test("loan savings selection rejects missing approval, wrong primary owner and missing savings detail", () => {
 const dto={account_id:1,appl_date:"2026-10-15",deposit_type_cd:1,scheme_id:1,cust_type_cd:2,cust_id_primary:10,op_mode_cd:1,status_cd:1,appl_status_cd:2,operational_status_cd:1,is_active:true,closing_date:null,sb:{sb_id:4}};
 const account = (value:unknown) => mapDepositAccountDto(depositAccountDtoSchema.parse(value) as DepositAccountDto);
 assert.equal(isEligibleBorrowerSavingsAccount(account(dto),10),true);
 assert.equal(isEligibleBorrowerSavingsAccount(account({...dto,appl_status_cd:null}),10),false);
 assert.equal(isEligibleBorrowerSavingsAccount(account({...dto,cust_id_primary:11}),10),false);
 assert.equal(isEligibleBorrowerSavingsAccount(account({...dto,sb:null}),10),false);
 assert.equal(isEligibleBorrowerSavingsAccount(account({...dto,closing_date:undefined}),10),false);
});

test("project funding includes other funding when checked", () => {
 const draft={...emptyProjectDraft(),totalProjectCost:"100",applicantContribution:"20",otherFunding:"30",proposedLoanAmount:"50"};
 assert.equal(projectFundingExceedsCost(draft),false);
 assert.equal(projectFundingExceedsCost({...draft,otherFunding:"30.01"}),true);
});

test("previous-account lookup excludes wrong primary borrowers and missing server outstanding", async () => {
 const { loadPreviousLoanAccounts } = await import("../src/features/los/applications/hooks/usePreviousLoanAccounts");
 const account = { loanAccountId:1, custIdPrimary:10, custTypeCd:2, statusCd:1, reportedPrincipalOutstanding:125, refAccountNo:"LN-1" };
 globalThis.fetch = (async (url) => {
  assert.match(String(url), /member_id=10/);
  return new Response(JSON.stringify({success:true,data:{items:[account,{...account,loanAccountId:2,custIdPrimary:11},{...account,loanAccountId:3,reportedPrincipalOutstanding:null}],meta:{total:3,perPage:50,currentPage:1,lastPage:1}}}),{headers:{"content-type":"application/json"}});
 }) as typeof fetch;
 const result = await loadPreviousLoanAccounts(10);
 assert.deepEqual(result.map((row) => row.loanAccountId),[1]);
});
