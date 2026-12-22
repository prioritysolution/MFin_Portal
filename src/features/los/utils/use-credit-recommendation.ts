"use client";
import { useRef, useState } from "react";
import { creditAssessmentIdentity, creditAssessmentRequestSchema, type CreditAssessmentHistoryRow, type CreditAssessmentRequest } from "../schemas/credit-assessment.schema";
import { fetchCreditAssessmentHistory, fetchLoanApplicationDetail, fetchLoanApplicationTimeline, isLosClientError, submitCreditAssessment } from "../services/los-client";

type AssessmentIdentity = ReturnType<typeof creditAssessmentIdentity>;
type Draft = { recommendation: CreditAssessmentRequest["recommendation_cd"]; notes: string; amount: string; tenure: string; conditions: string[]; phase: "idle" | "saving" | "uncertain" | "saved"; message: string | null; candidates: AssessmentIdentity[]; savedReference?: AssessmentIdentity; revision: number };
const empty = (): Draft => ({ recommendation:"approve", notes:"", amount:"", tenure:"", conditions:[], phase:"idle", message:null, candidates:[], savedReference:undefined, revision:0 });

type Pending = { input: CreditAssessmentRequest; before: ReadonlySet<AssessmentIdentity>; actorId: number };
export function createAssessmentSubmissionGate() {
 const locked = new Set<number>();
 return { begin(id: number) { if (locked.has(id)) return false; locked.add(id); return true; }, end(id: number) { locked.delete(id); } };
}
export async function readAllAssessmentHistory(applicationId: number): Promise<CreditAssessmentHistoryRow[]> {
 const rows: CreditAssessmentHistoryRow[] = [];
 let page = 1;
 while (true) {
  const data = await fetchCreditAssessmentHistory(applicationId, page, 200);
  if (data.meta.page !== page || data.items.some((row) => row.application_id !== applicationId)) throw new Error("Invalid history");
  rows.push(...data.items);
  if (page >= data.meta.last_page) break;
  page++;
 }
 if (new Set(rows.map(creditAssessmentIdentity)).size !== rows.length) throw new Error("Inconsistent history");
 return rows;
}
export function findAssessmentCandidates(rows: CreditAssessmentHistoryRow[], pending: Pending): AssessmentIdentity[] {
 return rows.filter((row) => !pending.before.has(creditAssessmentIdentity(row)) && (row.assessed_by ?? row.user_id) === pending.actorId && Boolean(row.assessed_at ?? row.created_at) && row.application_id === pending.input.application_id && row.recommendation_cd === pending.input.recommendation_cd && row.assessment_notes === pending.input.assessment_notes && (row.recommended_amount ?? null) === (pending.input.recommended_amount ?? null) && (row.recommended_tenure ?? null) === (pending.input.recommended_tenure ?? null) && JSON.stringify(row.conditions ?? []) === JSON.stringify(pending.input.conditions ?? [])).map(creditAssessmentIdentity);
}

export function useCreditRecommendation(actorId: number | null) {
 const [drafts, setDrafts] = useState<Record<number, Draft>>({});
 const locks = useRef(createAssessmentSubmissionGate());
 const pending = useRef(new Map<number, Pending>());
 const get = (id: number) => drafts[id] ?? empty();
 const update = (id: number, patch: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { ...(all[id] ?? empty()), ...patch } }));
 const reconcile = async (id: number) => {
  const item = pending.current.get(id);
  if (!item) return;
  try { const rows = await readAllAssessmentHistory(id); update(id, { candidates: findAssessmentCandidates(rows, item), revision: Date.now() }); }
  catch { update(id, { message:"reconcileError" }); }
 };
 const save = async (id: number, appliedAmount: number | null) => {
  const draft = get(id);
  if (draft.phase !== "idle" || !locks.current.begin(id)) return;
  const raw = { application_id:id, recommendation_cd:draft.recommendation, assessment_notes:draft.notes, recommended_amount:draft.amount.trim() || null, recommended_tenure:draft.tenure.trim() ? Number(draft.tenure) : null, conditions:draft.conditions };
  const parsed = creditAssessmentRequestSchema.safeParse(raw);
  if (!parsed.success || appliedAmount == null || !Number.isFinite(appliedAmount) || (parsed.data.recommended_amount != null && parsed.data.recommended_amount > appliedAmount) || actorId == null) { update(id, { message:"invalid" }); locks.current.end(id); return; }
  update(id, { phase:"saving", message:null });
  let baseline: CreditAssessmentHistoryRow[];
  try { baseline = await readAllAssessmentHistory(id); } catch { update(id, { phase:"idle", message:"baselineError" }); locks.current.end(id); return; }
  pending.current.set(id, { input:parsed.data, before:new Set(baseline.map(creditAssessmentIdentity)), actorId });
  try {
   const saved = await submitCreditAssessment(parsed.data);
   const savedReference = creditAssessmentIdentity(saved);
   if (saved.application_id !== id || baseline.some((row) => creditAssessmentIdentity(row) === savedReference)) throw new Error("Unexpected saved assessment");
   pending.current.delete(id);
   const refreshed = await Promise.allSettled([fetchCreditAssessmentHistory(id, 1, 20), fetchLoanApplicationDetail(id), fetchLoanApplicationTimeline(id)]);
   update(id, { phase:"saved", message:refreshed.some((item) => item.status === "rejected") ? "savedRefreshError" : "saved", savedReference, revision:Date.now() });
  } catch (error) {
   if (isLosClientError(error) && [401,403,404,422].includes(error.status)) { pending.current.delete(id); update(id, { phase:"idle", message: error.message }); locks.current.end(id); }
   else { update(id, { phase:"uncertain", message:"uncertain" }); await reconcile(id); }
  }
 };
 return { get, update, save, reconcile, reset: (id: number) => { pending.current.delete(id); locks.current.end(id); update(id, empty()); } };
}
