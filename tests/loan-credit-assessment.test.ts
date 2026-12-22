import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { creditAssessmentHistoryRowSchema, creditAssessmentIdentity, creditAssessmentRequestSchema } from "../src/features/los/schemas/credit-assessment.schema";
import { fetchCreditAssessmentHistory, submitCreditAssessment } from "../src/features/los/services/los-client";
import { createAssessmentSubmissionGate, findAssessmentCandidates, readAllAssessmentHistory } from "../src/features/los/utils/use-credit-recommendation";

const input = { application_id:20, recommendation_cd:"conditional" as const, assessment_notes:"Assessment", recommended_amount:9000, recommended_tenure:24, conditions:["Condition one"] };
const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json"}});

test("credit recommendation request validates documented input and preserves condition array", () => {
 assert.equal(creditAssessmentRequestSchema.parse(input).conditions?.[0], "Condition one");
 assert.equal(creditAssessmentRequestSchema.safeParse({...input, recommended_amount:1234567890.12}).success, true);
 assert.equal(creditAssessmentRequestSchema.parse({ ...input, recommended_amount: "1200.00" }).recommended_amount, 1200);
 for (const change of [{assessment_notes:" "}, {assessment_notes:"a".repeat(1001)}, {recommended_amount:0}, {recommended_amount:1.001}, {recommended_tenure:601}, {conditions:Array(21).fill("x")}, {conditions:["x".repeat(251)]}, {conditions:"one"}, {recommendation_cd:"sanctioned"}]) assert.equal(creditAssessmentRequestSchema.safeParse({...input,...change}).success, false);
});

test("browser submits the contracted payload and retrieves paginated history from the BFF", async () => {
 const calls: {url:string; method:string; body?:unknown}[] = [];
 globalThis.fetch = (async (url, init) => {
  calls.push({url:String(url),method:init?.method ?? "GET",body:init?.body ? JSON.parse(String(init.body)) : undefined});
  if (init?.method === "POST") return json({success:true,data:{ audit_id:50, application_id:20, assessed_by:4 }});
  const page = Number(new URL(String(url), "https://example.test").searchParams.get("page"));
  return json({success:true,data:{items:[{audit_id:page, application_id:20, user_id:4, created_at:"2026-12-18 10:00:00"}],meta:{total:2,page,per_page:200,last_page:2,has_more:page < 2}}});
 }) as typeof fetch;
 const rows = await readAllAssessmentHistory(20);
 assert.deepEqual(rows.map((row) => row.audit_id), [1,2]);
 assert.equal((await fetchCreditAssessmentHistory(20,2,200)).meta.page,2);
 assert.equal((await submitCreditAssessment(input)).audit_id, 50);
 assert.deepEqual(calls.at(-1)?.body, input);
 assert.ok(calls.every((call) => call.url.startsWith("/api/los/credit-assessments")));
});

test("uncertain save matches new audit ID, actor, timestamp and payload without resubmitting", () => {
 const pending = { input, before:new Set([1]), actorId:4 };
 const row = {audit_id:2,application_id:20,user_id:4,created_at:"2026-12-18 10:00:00",recommendation_cd:"conditional",assessment_notes:"Assessment",recommended_amount:9000,recommended_tenure:24,conditions:["Condition one"]};
 assert.deepEqual(findAssessmentCandidates([{...row,audit_id:1},row,{...row,audit_id:3,user_id:5},{...row,audit_id:4,application_id:21}],pending),[2]);
 const referenced = creditAssessmentHistoryRowSchema.parse({ ...row, audit_id: null, assessment_ref: "CA-020", recommended_amount: "9000.00" });
 assert.equal(creditAssessmentIdentity(referenced), "CA-020");
 assert.deepEqual(findAssessmentCandidates([referenced], pending), ["CA-020"]);
});

test("submission gate blocks duplicate clicks and isolates member application IDs", () => {
 const gate = createAssessmentSubmissionGate();
 assert.equal(gate.begin(20),true); assert.equal(gate.begin(20),false); assert.equal(gate.begin(21),true);
 gate.end(20); assert.equal(gate.begin(20),true);
});

test("validation and permission failures propagate without repeating a mutation", async () => {
 let calls = 0;
 globalThis.fetch = (async () => { calls++; return json({success:false,message:"Forbidden"},403); }) as typeof fetch;
 await assert.rejects(submitCreditAssessment(input)); assert.equal(calls,1);
});
