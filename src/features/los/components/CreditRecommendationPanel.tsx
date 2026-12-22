"use client";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Form";
import type { useCreditRecommendation } from "../utils/use-credit-recommendation";
import { CreditAssessmentHistory } from "./CreditAssessmentHistory";

type Controller = ReturnType<typeof useCreditRecommendation>;
export function CreditRecommendationPanel({ applicationId, appliedAmount, controller }: { applicationId: number; appliedAmount: number | null; controller: Controller }) {
 const t = useTranslations("loanModule.screens.creditAssessment.recommendation");
 const draft = controller.get(applicationId);
 const disabled = draft.phase !== "idle";
 const update = (patch: Parameters<Controller["update"]>[1]) => controller.update(applicationId, patch);
 const knownMessages = ["invalid", "baselineError", "uncertain", "reconcileError", "saved", "savedRefreshError"] as const;
 const key = knownMessages.find((item) => item === draft.message);
 return <div className="space-y-4">
  <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
   <h3 className="font-bold">{t("title")}</h3><Alert tone="info">{t("notSanction")}</Alert>
   {draft.message ? <Alert tone={draft.phase === "saved" ? "info" : "warning"}>{key ? t(key) : draft.message}</Alert> : null}
   {draft.savedReference != null ? <p className="font-mono">{typeof draft.savedReference === "number" ? `#${draft.savedReference}` : draft.savedReference}</p> : null}
   <SelectField label={t("decision")} value={draft.recommendation} disabled={disabled} options={(["approve","conditional","revision","reject"] as const).map((value) => ({value, label:t(value)}))} onChange={(value) => update({recommendation:value as typeof draft.recommendation})} />
   <div className="grid gap-3 sm:grid-cols-2"><TextField label={t("amount")} type="number" min="0.01" max="9999999999.99" step="0.01" value={draft.amount} disabled={disabled} onChange={(amount) => update({amount})} /><TextField label={t("tenure")} type="number" min="1" max="600" step="1" value={draft.tenure} disabled={disabled} onChange={(tenure) => update({tenure})} /></div>
   <TextAreaField label={t("notes")} value={draft.notes} required maxLength={1000} disabled={disabled} onChange={(notes) => update({notes})} />
   <div className="space-y-2"><p className="font-semibold">{t("conditions")}</p>{draft.conditions.map((condition,index) => <div key={index} className="flex gap-2"><div className="flex-1"><TextField label={`${t("condition")} ${index + 1}`} value={condition} maxLength={250} disabled={disabled} onChange={(value) => update({conditions:draft.conditions.map((old,i) => i === index ? value : old)})} /></div><Button type="button" variant="secondary" disabled={disabled} onClick={() => update({conditions:draft.conditions.filter((_,i) => i !== index)})}>{t("remove")}</Button></div>)}<Button type="button" size="sm" variant="secondary" disabled={disabled || draft.conditions.length >= 20} onClick={() => update({conditions:[...draft.conditions, ""]})}>{t("addCondition")}</Button></div>
   {draft.phase === "idle" ? <Button type="button" onClick={() => void controller.save(applicationId, appliedAmount)}>{t("save")}</Button> : null}
   {draft.phase === "saving" ? <p role="status">{t("saving")}</p> : null}
   {draft.phase === "uncertain" ? <><Button type="button" variant="secondary" onClick={() => void controller.reconcile(applicationId)}>{t("checkHistory")}</Button>{draft.candidates.length ? <p>{t("possibleMatches")}: {draft.candidates.map((id) => typeof id === "number" ? `#${id}` : id).join(", ")}</p> : null}</> : null}
   {draft.phase === "saved" ? <Button type="button" variant="secondary" onClick={() => controller.reset(applicationId)}>{t("newRecommendation")}</Button> : null}
  </section>
  <CreditAssessmentHistory key={applicationId} applicationId={applicationId} revision={draft.revision} />
 </div>;
}
